package com.mahvareh.watchtv

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import okhttp3.Request
import java.net.URI
import kotlin.math.max
import kotlin.math.min

/**
 * Native Kotlin HLS live segment recorder.
 *
 * Runs over OkHttp (bypassing WebView CORS restrictions) so users can record
 * NO_CORS_HOSTS (Telewebion, DarkNama, etc.) and http:// streams while watching
 * them through Media3 ExoPlayer, writing directly to Android MediaStore.
 */
class NativeHlsRecorder(
    private val mediaStoreWriter: MediaStoreWriter,
    private val onProgress: (bytes: Long, durationMs: Long) -> Unit,
    private val onError: (message: String) -> Unit,
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var job: Job? = null
    private var sessionId: String? = null
    private var startedAtMs: Long = 0L

    @Volatile
    var isRecording: Boolean = false
        private set

    fun start(streamUrl: String, filename: String) {
        stop()
        val sid = mediaStoreWriter.begin(filename, "video/mp2t")
        sessionId = sid
        startedAtMs = System.currentTimeMillis()
        isRecording = true

        job = scope.launch {
            try {
                var mediaPlaylistUrl = streamUrl
                var text = fetchText(streamUrl)
                if (text.contains("#EXT-X-STREAM-INF")) {
                    val bestVariant = pickHighestBandwidthVariant(text, streamUrl)
                        ?: throw IllegalStateException("No playable variant in master playlist")
                    mediaPlaylistUrl = bestVariant
                    text = fetchText(bestVariant)
                }

                val seenSegments = LinkedHashSet<String>()
                var failCount = 0
                var firstPoll = true

                while (isActive && isRecording) {
                    try {
                        val playlistText = if (firstPoll) text else fetchText(mediaPlaylistUrl)
                        firstPoll = false
                        val parsed = parseMediaPlaylist(playlistText, mediaPlaylistUrl)
                        if (parsed.encrypted) {
                            throw IllegalStateException("Encrypted HLS stream cannot be recorded")
                        }
                        val tailCount = max(2, min(8, (30 / max(1, parsed.targetDuration))))
                        val candidates = parsed.segments.takeLast(tailCount)
                        for (segUrl in candidates) {
                            if (!isActive || !isRecording) break
                            if (!seenSegments.add(segUrl)) continue
                            val bytes = fetchBytes(segUrl) ?: continue
                            if (bytes.isEmpty()) continue
                            val total = mediaStoreWriter.append(sid, bytes)
                            onProgress(total, System.currentTimeMillis() - startedAtMs)
                        }
                        // Prevent unbounded memory growth on long recordings
                        if (seenSegments.size > 400) {
                            val toDrop = seenSegments.size - 200
                            val iter = seenSegments.iterator()
                            repeat(toDrop) { if (iter.hasNext()) { iter.next(); iter.remove() } }
                        }
                        failCount = 0
                        delay(max(2_000L, parsed.targetDuration * 1_000L))
                    } catch (e: Exception) {
                        if (!isActive || !isRecording) break
                        failCount++
                        if (failCount >= 3) {
                            throw e
                        }
                        delay(3_000L)
                    }
                }
            } catch (e: Exception) {
                if (isRecording) {
                    isRecording = false
                    val sidToClose = sessionId
                    sessionId = null
                    if (sidToClose != null) {
                        runCatching { mediaStoreWriter.abort(sidToClose) }
                    }
                    onError(e.message ?: "Native HLS recording failed")
                }
            }
        }
    }

    fun stop(): MediaStoreWriter.WriteResult? {
        isRecording = false
        job?.cancel()
        job = null
        val sid = sessionId ?: return null
        sessionId = null
        return runCatching { mediaStoreWriter.finish(sid) }.getOrElse {
            mediaStoreWriter.abort(sid)
            null
        }
    }

    private data class ParsedPlaylist(
        val encrypted: Boolean,
        val targetDuration: Int,
        val segments: List<String>,
    )

    private fun parseMediaPlaylist(text: String, baseUrl: String): ParsedPlaylist {
        val encrypted = text.contains("#EXT-X-KEY")
        val targetMatch = Regex("#EXT-X-TARGETDURATION:\\s*(\\d+)").find(text)
        val target = targetMatch?.groupValues?.getOrNull(1)?.toIntOrNull() ?: 6
        val segments = mutableListOf<String>()
        for (raw in text.lineSequence()) {
            val line = raw.trim()
            if (line.isEmpty() || line.startsWith("#")) continue
            segments.add(resolveUrl(line, baseUrl))
        }
        return ParsedPlaylist(encrypted = encrypted, targetDuration = target, segments = segments)
    }

    private fun pickHighestBandwidthVariant(masterText: String, masterUrl: String): String? {
        val lines = masterText.lines()
        var bestUrl: String? = null
        var bestBw = -1L
        var i = 0
        while (i < lines.size) {
            val line = lines[i].trim()
            if (line.startsWith("#EXT-X-STREAM-INF")) {
                val bw = Regex("BANDWIDTH=(\\d+)").find(line)?.groupValues?.getOrNull(1)?.toLongOrNull() ?: 0L
                var j = i + 1
                while (j < lines.size && (lines[j].isBlank() || lines[j].trim().startsWith("#"))) {
                    j++
                }
                if (j < lines.size) {
                    val uri = lines[j].trim()
                    if (uri.isNotEmpty() && bw >= bestBw) {
                        bestBw = bw
                        bestUrl = resolveUrl(uri, masterUrl)
                    }
                }
            }
            i++
        }
        return bestUrl
    }

    private fun resolveUrl(uri: String, baseUrl: String): String {
        return runCatching { URI(baseUrl).resolve(uri).toString() }.getOrDefault(uri)
    }

    private fun fetchText(url: String): String {
        val req = Request.Builder().url(url).get().build()
        PlaybackService.sharedOkHttpClient.newCall(req).execute().use { res ->
            if (!res.isSuccessful) throw IllegalStateException("HTTP ${res.code}")
            return res.body?.string() ?: ""
        }
    }

    private fun fetchBytes(url: String): ByteArray? {
        val req = Request.Builder().url(url).get().build()
        return runCatching {
            PlaybackService.sharedOkHttpClient.newCall(req).execute().use { res ->
                if (!res.isSuccessful) return null
                res.body?.bytes()
            }
        }.getOrNull()
    }
}
