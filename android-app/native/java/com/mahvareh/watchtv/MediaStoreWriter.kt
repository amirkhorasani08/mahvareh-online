package com.mahvareh.watchtv

import android.content.ContentValues
import android.content.Context
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import java.io.File
import java.io.FileOutputStream
import java.io.OutputStream
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/**
 * Streams recorded video/audio files (MP4 from rec-mp4.js or TS from NativeHlsRecorder)
 * directly into Android MediaStore under Movies/MahvarehOnline/ so recordings appear
 * immediately in Samsung Gallery, MIUI Gallery, and Google Photos.
 *
 * Uses chunked writes to avoid OOM on large 50MB-250MB recordings over the Capacitor bridge.
 */
class MediaStoreWriter(private val context: Context) {

    data class WriteResult(
        val uri: String,
        val displayName: String,
        val bytesWritten: Long,
    )

    private data class Session(
        val id: String,
        val displayName: String,
        val mimeType: String,
        val outputStream: OutputStream,
        val contentUri: Uri?,
        val legacyFile: File?,
        var bytesWritten: Long = 0L,
    )

    private val sessions = ConcurrentHashMap<String, Session>()

    fun begin(rawFilename: String, mimeType: String): String {
        val displayName = sanitizeFilename(rawFilename, mimeType)
        val safeMime = mimeType.ifBlank { guessMimeType(displayName) }
        val sessionId = UUID.randomUUID().toString()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, displayName)
                put(MediaStore.MediaColumns.MIME_TYPE, safeMime)
                put(
                    MediaStore.MediaColumns.RELATIVE_PATH,
                    "${Environment.DIRECTORY_MOVIES}/$SUBFOLDER",
                )
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }
            val collection = MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
            val uri = context.contentResolver.insert(collection, values)
                ?: throw IllegalStateException("Failed to create MediaStore entry")
            val stream = context.contentResolver.openOutputStream(uri, "w")
                ?: run {
                    context.contentResolver.delete(uri, null, null)
                    throw IllegalStateException("Failed to open MediaStore output stream")
                }
            sessions[sessionId] = Session(
                id = sessionId,
                displayName = displayName,
                mimeType = safeMime,
                outputStream = stream,
                contentUri = uri,
                legacyFile = null,
            )
        } else {
            @Suppress("DEPRECATION")
            val baseDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES)
            val targetDir = File(baseDir, SUBFOLDER).apply { mkdirs() }
            val outFile = uniqueFile(targetDir, displayName)
            val stream = FileOutputStream(outFile)
            sessions[sessionId] = Session(
                id = sessionId,
                displayName = outFile.name,
                mimeType = safeMime,
                outputStream = stream,
                contentUri = null,
                legacyFile = outFile,
            )
        }
        return sessionId
    }

    fun append(sessionId: String, bytes: ByteArray): Long {
        val session = sessions[sessionId]
            ?: throw IllegalArgumentException("Unknown MediaStore session: $sessionId")
        synchronized(session) {
            session.outputStream.write(bytes)
            session.bytesWritten += bytes.size
            return session.bytesWritten
        }
    }

    fun finish(sessionId: String): WriteResult {
        val session = sessions.remove(sessionId)
            ?: throw IllegalArgumentException("Unknown MediaStore session: $sessionId")
        synchronized(session) {
            session.outputStream.flush()
            session.outputStream.close()
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && session.contentUri != null) {
            val done = ContentValues().apply {
                put(MediaStore.MediaColumns.IS_PENDING, 0)
            }
            context.contentResolver.update(session.contentUri, done, null, null)
            return WriteResult(
                uri = session.contentUri.toString(),
                displayName = session.displayName,
                bytesWritten = session.bytesWritten,
            )
        }

        val file = session.legacyFile
            ?: throw IllegalStateException("Missing legacy output file")
        MediaScannerConnection.scanFile(
            context,
            arrayOf(file.absolutePath),
            arrayOf(session.mimeType),
            null,
        )
        return WriteResult(
            uri = Uri.fromFile(file).toString(),
            displayName = session.displayName,
            bytesWritten = session.bytesWritten,
        )
    }

    fun abort(sessionId: String) {
        val session = sessions.remove(sessionId) ?: return
        runCatching {
            synchronized(session) {
                session.outputStream.close()
            }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && session.contentUri != null) {
            runCatching { context.contentResolver.delete(session.contentUri, null, null) }
        } else {
            runCatching { session.legacyFile?.delete() }
        }
    }

    fun abortAll() {
        for (id in sessions.keys.toList()) {
            abort(id)
        }
    }

    private fun sanitizeFilename(raw: String, mimeType: String): String {
        val cleaned = raw
            .replace(Regex("[\\\\/:*?\"<>|]"), "_")
            .trim()
            .take(100)
        if (cleaned.isNotEmpty()) return cleaned
        val ext = when {
            mimeType.contains("mp2t") -> "ts"
            mimeType.contains("webm") -> "webm"
            else -> "mp4"
        }
        return "mahvareh-${System.currentTimeMillis()}.$ext"
    }

    private fun guessMimeType(name: String): String {
        val lower = name.lowercase()
        return when {
            lower.endsWith(".ts") -> "video/mp2t"
            lower.endsWith(".webm") -> "video/webm"
            else -> "video/mp4"
        }
    }

    private fun uniqueFile(dir: File, name: String): File {
        var candidate = File(dir, name)
        if (!candidate.exists()) return candidate
        val dot = name.lastIndexOf('.')
        val stem = if (dot > 0) name.substring(0, dot) else name
        val ext = if (dot > 0) name.substring(dot) else ""
        var i = 1
        while (candidate.exists()) {
            candidate = File(dir, "$stem-$i$ext")
            i++
        }
        return candidate
    }

    companion object {
        const val SUBFOLDER = "MahvarehOnline"
    }
}
