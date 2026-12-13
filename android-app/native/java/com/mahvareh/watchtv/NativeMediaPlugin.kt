package com.mahvareh.watchtv

import android.content.ComponentName
import android.net.Uri
import android.os.Build
import android.util.Base64
import android.util.Log
import androidx.annotation.OptIn
import androidx.core.content.ContextCompat
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.Tracks
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.common.util.concurrent.ListenableFuture
import okhttp3.Request
import java.util.concurrent.Executors

/**
 * Capacitor native plugin bridging the web/TV UI to:
 *  - AndroidX Media3 (ExoPlayer + MediaSessionService)
 *  - MediaStore chunked video saves (for rec-mp4.js)
 *  - Native CORS-free HLS recording (NativeHlsRecorder)
 *  - Android PiP, Fullscreen, and TV remote key dispatch
 */
@OptIn(UnstableApi::class)
@CapacitorPlugin(name = "NativeMedia")
class NativeMediaPlugin : Plugin() {

    private val ioExecutor = Executors.newSingleThreadExecutor()
    private lateinit var mediaStoreWriter: MediaStoreWriter
    private lateinit var hlsRecorder: NativeHlsRecorder

    private var controllerFuture: ListenableFuture<MediaController>? = null
    private var mediaController: MediaController? = null
    private var fallbackPlayer: ExoPlayer? = null
    private var observedRenderPlayer: Player? = null
    private var pendingPlayRequest: PendingPlay? = null

    private val activePlayer: Player?
        get() = mediaController ?: fallbackPlayer

    private data class PendingPlay(
        val url: String,
        val title: String,
        val subtitle: String,
        val logo: String,
        val audioOnly: Boolean,
        val headers: Map<String, String>,
        val bounds: JSObject?,
    )

    private val mainActivity: MainActivity?
        get() = activity as? MainActivity

    private val renderFrameListener = object : Player.Listener {
        override fun onRenderedFirstFrame() {
            notifyListeners("firstFrame", JSObject().put("rendered", true))
            emitState("playing")
        }
    }

    private val playerListener = object : Player.Listener {
        override fun onPlaybackStateChanged(playbackState: Int) {
            val state = when (playbackState) {
                Player.STATE_BUFFERING -> "buffering"
                Player.STATE_READY -> if (activePlayer?.isPlaying == true) "playing" else "paused"
                Player.STATE_ENDED -> "ended"
                else -> "idle"
            }
            emitState(state)
            if (playbackState == Player.STATE_READY) {
                val p = activePlayer
                val videoDisabled = p?.trackSelectionParameters?.disabledTrackTypes?.contains(C.TRACK_TYPE_VIDEO) == true
                if (videoDisabled) {
                    notifyListeners("firstFrame", JSObject().put("rendered", true))
                }
            }
        }

        override fun onIsPlayingChanged(isPlaying: Boolean) {
            val p = activePlayer ?: return
            if (p.playbackState == Player.STATE_READY) {
                emitState(if (isPlaying) "playing" else "paused")
            }
        }

        override fun onTracksChanged(tracks: Tracks) {
            val heights = linkedMapOf<Int, JSObject>()
            for (group in tracks.groups) {
                if (group.type != C.TRACK_TYPE_VIDEO) continue
                for (i in 0 until group.length) {
                    val fmt = group.getTrackFormat(i)
                    val h = fmt.height
                    if (h > 0 && !heights.containsKey(h)) {
                        val level = JSObject().apply {
                            put("height", h)
                            put("bitrate", fmt.bitrate)
                            put("label", "${h}p")
                        }
                        heights[h] = level
                    }
                }
            }
            if (heights.isNotEmpty()) {
                val arr = JSArray()
                heights.entries
                    .sortedByDescending { it.key }
                    .forEach { arr.put(it.value) }
                notifyListeners("tracks", JSObject().put("levels", arr))
            }
        }

        override fun onPlayerError(error: PlaybackException) {
            val payload = JSObject().apply {
                put("code", error.errorCodeName)
                put("message", error.message ?: "Playback error")
            }
            notifyListeners("error", payload)
        }
    }

    override fun load() {
        super.load()
        mediaStoreWriter = MediaStoreWriter(context.applicationContext)
        hlsRecorder = NativeHlsRecorder(
            mediaStoreWriter = mediaStoreWriter,
            onProgress = { bytes, durationMs ->
                notifyListeners(
                    "recordingProgress",
                    JSObject().apply {
                        put("bytes", bytes)
                        put("durationMs", durationMs)
                    },
                )
            },
            onError = { msg ->
                notifyListeners("recordingError", JSObject().put("message", msg))
            },
        )
        mainActivity?.registerNativeMediaPlugin(this)
        connectMediaController()
    }

    override fun handleOnDestroy() {
        hlsRecorder.stop()
        mediaStoreWriter.abortAll()
        observedRenderPlayer?.removeListener(renderFrameListener)
        observedRenderPlayer = null
        mediaController?.removeListener(playerListener)
        controllerFuture?.let { MediaController.releaseFuture(it) }
        controllerFuture = null
        mediaController = null
        fallbackPlayer?.removeListener(playerListener)
        fallbackPlayer?.release()
        fallbackPlayer = null
        ioExecutor.shutdownNow()
        super.handleOnDestroy()
    }

    /**
     * Media3 MediaController communicates over Binder IPC and does NOT support
     * COMMAND_SET_VIDEO_SURFACE, so binding PlayerView to a MediaController plays
     * audio only with a blank video surface. Always attach PlayerView directly to
     * the real in-process ExoPlayer hosted by PlaybackService (or fallbackPlayer).
     */
    private fun resolveRenderPlayer(): Player? {
        return PlaybackService.activePlayer ?: fallbackPlayer
    }

    private fun observeRenderPlayer(renderPlayer: Player?) {
        if (observedRenderPlayer === renderPlayer) return
        observedRenderPlayer?.removeListener(renderFrameListener)
        observedRenderPlayer = renderPlayer
        renderPlayer?.addListener(renderFrameListener)
    }

    private fun attachRenderPlayer() {
        val renderPlayer = resolveRenderPlayer()
        if (renderPlayer != null) {
            observeRenderPlayer(renderPlayer)
            mainActivity?.attachPlayer(renderPlayer)
        }
    }

    private fun ensureFallbackPlayer(): ExoPlayer {
        fallbackPlayer?.let { return it }
        val p = PlaybackService.createExoPlayer(context.applicationContext)
        p.addListener(playerListener)
        fallbackPlayer = p
        observeRenderPlayer(p)
        mainActivity?.attachPlayer(p)
        return p
    }

    private fun connectMediaController() {
        if (mediaController != null) return
        val existing = controllerFuture
        if (existing != null && !existing.isDone && !existing.isCancelled) return
        val appCtx = context.applicationContext
        val token = SessionToken(appCtx, ComponentName(appCtx, PlaybackService::class.java))
        val future = MediaController.Builder(appCtx, token).buildAsync()
        controllerFuture = future
        future.addListener(
            {
                try {
                    val controller = future.get()
                    mediaController = controller
                    controller.addListener(playerListener)
                    attachRenderPlayer()
                    pendingPlayRequest?.let { req ->
                        pendingPlayRequest = null
                        startPlayback(controller, req)
                    }
                } catch (err: Throwable) {
                    Log.e("NativeMediaPlugin", "MediaController connection failed; falling back to local ExoPlayer", err)
                    controllerFuture = null
                    pendingPlayRequest?.let { req ->
                        pendingPlayRequest = null
                        val local = ensureFallbackPlayer()
                        startPlayback(local, req)
                    }
                }
            },
            ContextCompat.getMainExecutor(appCtx),
        )
    }

    fun emitRemoteKey(key: String) {
        notifyListeners("remoteKey", JSObject().put("key", key))
    }

    fun emitFullscreenChanged(fullscreen: Boolean) {
        notifyListeners("fullscreenChange", JSObject().put("fullscreen", fullscreen))
    }

    fun emitPipChanged(inPip: Boolean) {
        notifyListeners("pipChange", JSObject().put("inPip", inPip))
    }

    fun emitInsetsChanged(insets: MainActivity.SafeInsets) {
        notifyListeners("insetsChange", safeInsetsToJsObject(insets))
    }

    private fun safeInsetsToJsObject(insets: MainActivity.SafeInsets): JSObject {
        return JSObject().apply {
            put("top", insets.top)
            put("bottom", insets.bottom)
            put("left", insets.left)
            put("right", insets.right)
            put("navMode", insets.navMode)
            put("isFullscreen", insets.isFullscreen)
        }
    }

    fun isActivelyPlayingVideo(): Boolean {
        val c = activePlayer ?: return false
        val videoDisabled = c.trackSelectionParameters.disabledTrackTypes.contains(C.TRACK_TYPE_VIDEO)
        return c.isPlaying && !videoDisabled
    }

    private fun emitState(state: String) {
        notifyListeners("stateChange", JSObject().put("state", state))
    }

    @PluginMethod
    fun getEnvironment(call: PluginCall) {
        val isTv = mainActivity?.isAndroidTv == true
        val supportsPip = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !isTv
        val insets = mainActivity?.getCurrentSafeInsets() ?: MainActivity.SafeInsets()
        val ret = JSObject().apply {
            put("isNative", true)
            put("isTv", isTv)
            put("sdkInt", Build.VERSION.SDK_INT)
            put("supportsDash", true)
            put("supportsHttp", true)
            put("supportsNoCors", true)
            put("supportsMediaStore", true)
            put("supportsPip", supportsPip)
            put("insets", safeInsetsToJsObject(insets))
        }
        call.resolve(ret)
    }

    @PluginMethod
    fun getSafeInsets(call: PluginCall) {
        val insets = mainActivity?.getCurrentSafeInsets() ?: MainActivity.SafeInsets()
        call.resolve(safeInsetsToJsObject(insets))
    }

    @PluginMethod
    fun play(call: PluginCall) {
        val url = call.getString("url")?.trim().orEmpty()
        if (url.isEmpty()) {
            call.reject("Missing stream URL")
            return
        }
        val title = call.getString("title") ?: ""
        val subtitle = call.getString("subtitle") ?: ""
        val logo = call.getString("logo") ?: ""
        val audioOnly = call.getBoolean("audioOnly", false) ?: false
        val bounds = call.getObject("bounds")
        val headersObj = call.getObject("headers")
        val headers = mutableMapOf<String, String>()
        if (headersObj != null) {
            val keys = headersObj.keys()
            while (keys.hasNext()) {
                val k = keys.next()
                val v = headersObj.optString(k, "")
                if (v.isNotEmpty()) headers[k] = v
            }
        }

        val req = PendingPlay(url, title, subtitle, logo, audioOnly, headers, bounds)
        val act = activity
        if (act == null) {
            call.reject("Activity unavailable")
            return
        }
        act.runOnUiThread {
            val player = activePlayer
            if (player == null) {
                pendingPlayRequest = req
                connectMediaController()
            } else {
                startPlayback(player, req)
            }
            call.resolve(JSObject().put("ok", true))
        }
    }

    private fun startPlayback(player: Player, req: PendingPlay) {
        try {
            PlaybackService.setRequestHeaders(req.headers)
            // Bind the real ExoPlayer (not MediaController) to PlayerView's TextureView
            val renderPlayer = resolveRenderPlayer()
            if (renderPlayer != null) {
                observeRenderPlayer(renderPlayer)
                mainActivity?.attachPlayer(renderPlayer)
            } else {
                observeRenderPlayer(player)
                mainActivity?.attachPlayer(player)
            }

            emitState("buffering")

            if (req.bounds != null) {
                applyBounds(req.bounds)
            } else {
                mainActivity?.setPlayerSurfaceBounds(
                    x = 0,
                    y = 0,
                    width = 0,
                    height = 0,
                    visible = !req.audioOnly,
                    fullscreen = mainActivity?.isAndroidTv == true,
                )
            }

            val metadataBuilder = MediaMetadata.Builder()
                .setTitle(req.title)
                .setSubtitle(req.subtitle)
            if (req.logo.isNotEmpty()) {
                runCatching { metadataBuilder.setArtworkUri(Uri.parse(req.logo)) }
            }

            val mediaItem = MediaItem.Builder()
                .setUri(Uri.parse(req.url))
                .setMediaMetadata(metadataBuilder.build())
                .build()

            val params = player.trackSelectionParameters
                .buildUpon()
                .clearVideoSizeConstraints()
                .setTrackTypeDisabled(C.TRACK_TYPE_VIDEO, req.audioOnly)
                .build()
            player.trackSelectionParameters = params
            player.setMediaItem(mediaItem)
            player.prepare()
            player.playWhenReady = true
        } catch (err: Throwable) {
            Log.e("NativeMediaPlugin", "startPlayback failed", err)
            notifyListeners(
                "error",
                JSObject().apply {
                    put("code", "START_PLAYBACK_FAILED")
                    put("message", err.message ?: "Playback error")
                },
            )
        }
    }

    @PluginMethod
    fun stop(call: PluginCall) {
        activity?.runOnUiThread {
            pendingPlayRequest = null
            activePlayer?.stop()
            activePlayer?.clearMediaItems()
            mainActivity?.hidePlayerSurface()
            call.resolve(JSObject().put("ok", true))
        } ?: call.resolve(JSObject().put("ok", true))
    }

    @PluginMethod
    fun pause(call: PluginCall) {
        activity?.runOnUiThread {
            activePlayer?.pause()
            call.resolve(JSObject().put("ok", true))
        } ?: call.resolve(JSObject().put("ok", true))
    }

    @PluginMethod
    fun resume(call: PluginCall) {
        activity?.runOnUiThread {
            activePlayer?.play()
            call.resolve(JSObject().put("ok", true))
        } ?: call.resolve(JSObject().put("ok", true))
    }

    @PluginMethod
    fun togglePlayPause(call: PluginCall) {
        activity?.runOnUiThread {
            val c = activePlayer
            if (c != null) {
                if (c.isPlaying) c.pause() else c.play()
            }
            call.resolve(JSObject().put("ok", true))
        } ?: call.resolve(JSObject().put("ok", true))
    }

    @PluginMethod
    fun setQuality(call: PluginCall) {
        val height = call.getInt("height", 0) ?: 0
        activity?.runOnUiThread {
            val c = activePlayer
            if (c != null) {
                val builder = c.trackSelectionParameters.buildUpon()
                    .setTrackTypeDisabled(C.TRACK_TYPE_VIDEO, false)
                if (height <= 0) {
                    builder.clearVideoSizeConstraints()
                } else {
                    builder.setMaxVideoSize(Int.MAX_VALUE, height)
                    builder.setMinVideoSize(0, maxOf(0, height - 120))
                }
                c.trackSelectionParameters = builder.build()
            }
            call.resolve(JSObject().put("ok", true).put("height", height))
        } ?: call.resolve(JSObject().put("ok", true).put("height", height))
    }

    @PluginMethod
    fun setAudioOnly(call: PluginCall) {
        val audioOnly = call.getBoolean("audioOnly", false) ?: false
        activity?.runOnUiThread {
            val c = activePlayer
            if (c != null) {
                c.trackSelectionParameters = c.trackSelectionParameters
                    .buildUpon()
                    .setTrackTypeDisabled(C.TRACK_TYPE_VIDEO, audioOnly)
                    .build()
            }
            mainActivity?.setPlayerSurfaceVisible(!audioOnly)
            call.resolve(JSObject().put("ok", true).put("audioOnly", audioOnly))
        } ?: call.resolve(JSObject().put("ok", true).put("audioOnly", audioOnly))
    }

    @PluginMethod
    fun setFullscreen(call: PluginCall) {
        val fullscreen = call.getBoolean("fullscreen", false) ?: false
        activity?.runOnUiThread {
            mainActivity?.setNativeFullscreen(fullscreen)
            call.resolve(JSObject().put("ok", true).put("fullscreen", fullscreen))
        } ?: call.resolve(JSObject().put("ok", true).put("fullscreen", fullscreen))
    }

    @PluginMethod
    fun setResizeMode(call: PluginCall) {
        val mode = call.getString("mode")?.lowercase() ?: "fit"
        activity?.runOnUiThread {
            mainActivity?.setPlayerResizeMode(mode)
            call.resolve(JSObject().put("ok", true).put("mode", mode))
        } ?: call.resolve(JSObject().put("ok", true).put("mode", mode))
    }

    @PluginMethod
    fun setMuted(call: PluginCall) {
        val muted = call.getBoolean("muted", false) ?: false
        activity?.runOnUiThread {
            activePlayer?.volume = if (muted) 0f else 1f
            call.resolve(JSObject().put("ok", true).put("muted", muted))
        } ?: call.resolve(JSObject().put("ok", true).put("muted", muted))
    }

    @PluginMethod
    fun enterPip(call: PluginCall) {
        activity?.runOnUiThread {
            val entered = mainActivity?.enterNativePip() == true
            call.resolve(JSObject().put("ok", entered))
        } ?: call.resolve(JSObject().put("ok", false))
    }

    @PluginMethod
    fun setBounds(call: PluginCall) {
        activity?.runOnUiThread {
            applyBounds(call.data)
            call.resolve(JSObject().put("ok", true))
        } ?: call.resolve(JSObject().put("ok", true))
    }

    private fun applyBounds(data: JSObject) {
        val x = data.optInt("x", 0)
        val y = data.optInt("y", 0)
        val width = data.optInt("width", 0)
        val height = data.optInt("height", 0)
        val visible = data.optBoolean("visible", true)
        val fullscreen = data.optBoolean("fullscreen", false)
        val behindWebView = data.optBoolean("behindWebView", true)
        mainActivity?.setPlayerSurfaceBounds(x, y, width, height, visible, fullscreen, behindWebView)
    }

    // --- MediaStore chunked write bridge (for rec-mp4.js) ---

    @PluginMethod
    fun beginMediaWrite(call: PluginCall) {
        val filename = call.getString("filename") ?: "mahvareh-${System.currentTimeMillis()}.mp4"
        val mimeType = call.getString("mimeType") ?: "video/mp4"
        ioExecutor.execute {
            try {
                val sessionId = mediaStoreWriter.begin(filename, mimeType)
                call.resolve(JSObject().put("sessionId", sessionId))
            } catch (e: Exception) {
                call.reject("beginMediaWrite failed: ${e.message}", e)
            }
        }
    }

    @PluginMethod
    fun appendMediaChunk(call: PluginCall) {
        val sessionId = call.getString("sessionId")
        val data = call.getString("data")
        if (sessionId.isNullOrEmpty() || data.isNullOrEmpty()) {
            call.reject("Missing sessionId or data")
            return
        }
        ioExecutor.execute {
            try {
                val bytes = Base64.decode(data, Base64.DEFAULT)
                val written = mediaStoreWriter.append(sessionId, bytes)
                call.resolve(JSObject().put("bytesWritten", written))
            } catch (e: Exception) {
                call.reject("appendMediaChunk failed: ${e.message}", e)
            }
        }
    }

    @PluginMethod
    fun finishMediaWrite(call: PluginCall) {
        val sessionId = call.getString("sessionId")
        if (sessionId.isNullOrEmpty()) {
            call.reject("Missing sessionId")
            return
        }
        ioExecutor.execute {
            try {
                val res = mediaStoreWriter.finish(sessionId)
                call.resolve(
                    JSObject().apply {
                        put("ok", true)
                        put("uri", res.uri)
                        put("displayName", res.displayName)
                        put("bytesWritten", res.bytesWritten)
                    },
                )
            } catch (e: Exception) {
                call.reject("finishMediaWrite failed: ${e.message}", e)
            }
        }
    }

    @PluginMethod
    fun abortMediaWrite(call: PluginCall) {
        val sessionId = call.getString("sessionId")
        if (!sessionId.isNullOrEmpty()) {
            ioExecutor.execute { mediaStoreWriter.abort(sessionId) }
        }
        call.resolve(JSObject().put("ok", true))
    }

    // --- Native HLS live recording (for ExoPlayer / NO_CORS streams) ---

    @PluginMethod
    fun startNativeRecording(call: PluginCall) {
        val url = call.getString("url")?.trim().orEmpty()
        val filename = call.getString("filename") ?: "mahvareh-${System.currentTimeMillis()}.ts"
        if (url.isEmpty()) {
            call.reject("Missing recording stream URL")
            return
        }
        ioExecutor.execute {
            try {
                hlsRecorder.start(url, filename)
                call.resolve(JSObject().put("ok", true))
            } catch (e: Exception) {
                call.resolve(JSObject().put("ok", false).put("error", e.message ?: "start failed"))
            }
        }
    }

    @PluginMethod
    fun stopNativeRecording(call: PluginCall) {
        ioExecutor.execute {
            val res = hlsRecorder.stop()
            if (res == null) {
                call.resolve(JSObject().put("ok", false))
            } else {
                call.resolve(
                    JSObject().apply {
                        put("ok", true)
                        put("uri", res.uri)
                        put("displayName", res.displayName)
                        put("bytesWritten", res.bytesWritten)
                    },
                )
            }
        }
    }

    // --- CORS-free HTTP text fetch for playlists / EPG ---

    @PluginMethod
    fun fetchText(call: PluginCall) {
        val url = call.getString("url")?.trim().orEmpty()
        if (url.isEmpty()) {
            call.reject("Missing URL")
            return
        }
        ioExecutor.execute {
            try {
                val reqBuilder = Request.Builder().url(url).get()
                val headersObj = call.getObject("headers")
                if (headersObj != null) {
                    val keys = headersObj.keys()
                    while (keys.hasNext()) {
                        val k = keys.next()
                        val v = headersObj.optString(k, "")
                        if (v.isNotEmpty()) reqBuilder.header(k, v)
                    }
                }
                PlaybackService.sharedOkHttpClient.newCall(reqBuilder.build()).execute().use { res ->
                    if (!res.isSuccessful) {
                        call.reject("HTTP ${res.code}")
                        return@execute
                    }
                    call.resolve(JSObject().put("text", res.body?.string() ?: ""))
                }
            } catch (e: Exception) {
                call.reject("fetchText failed: ${e.message}", e)
            }
        }
    }
}
