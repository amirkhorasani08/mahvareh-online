package com.mahvareh.watchtv

import android.content.Context
import android.content.Intent
import android.util.Log
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit

/**
 * AndroidX Media3 MediaSessionService hosting the shared ExoPlayer instance.
 *
 * Keeps radio (radio.m3u) and audio-only streams alive in the background with
 * system media notifications, lock-screen controls, and hardware decoding for
 * HLS (.m3u8), DASH (.mpd), HTTP cleartext, and NO_CORS hosts.
 */
@OptIn(UnstableApi::class)
class PlaybackService : MediaSessionService() {

    private var mediaSession: MediaSession? = null
    private var player: ExoPlayer? = null

    override fun onCreate() {
        super.onCreate()
        val exoPlayer = createExoPlayer(this)
        player = exoPlayer
        activePlayer = exoPlayer
        mediaSession = MediaSession.Builder(this, exoPlayer).build()
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? {
        return mediaSession
    }

    override fun onUpdateNotification(session: MediaSession, startInForegroundRequired: Boolean) {
        // Guard against Android 12+ ForegroundServiceStartNotAllowedException or stripped
        // AOSP Android TV ROM notification restrictions so playback never crashes the app.
        runCatching {
            super.onUpdateNotification(session, startInForegroundRequired)
        }.onFailure { err ->
            Log.w("PlaybackService", "Media notification update skipped", err)
        }
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        val p = player
        if (p == null || !p.playWhenReady || p.mediaItemCount == 0) {
            stopSelf()
        }
    }

    override fun onDestroy() {
        activePlayer = null
        mediaSession?.run {
            player.release()
            release()
        }
        mediaSession = null
        player = null
        super.onDestroy()
    }

    companion object {
        const val USER_AGENT =
            "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"

        @Volatile
        var activePlayer: ExoPlayer? = null
            private set

        @Volatile
        private var currentCustomHeaders: Map<String, String> = emptyMap()

        fun setRequestHeaders(headers: Map<String, String>) {
            currentCustomHeaders = headers
        }

        val sharedOkHttpClient: OkHttpClient by lazy {
            OkHttpClient.Builder()
                .followRedirects(true)
                .followSslRedirects(true)
                .connectTimeout(15, TimeUnit.SECONDS)
                .readTimeout(20, TimeUnit.SECONDS)
                .addInterceptor { chain ->
                    val original = chain.request()
                    val builder = original.newBuilder()
                    if (original.header("User-Agent") == null) {
                        builder.header("User-Agent", USER_AGENT)
                    }
                    // Automatic Referer for Persian streams that enforce Origin/Referer checks
                    val host = original.url.host.lowercase()
                    if (host.endsWith("telewebion.ir") && original.header("Referer") == null) {
                        builder.header("Referer", "https://telewebion.ir/")
                        builder.header("Origin", "https://telewebion.ir")
                    }
                    for ((k, v) in currentCustomHeaders) {
                        if (k.isNotBlank() && v.isNotBlank()) {
                            runCatching { builder.header(k, v) }
                        }
                    }
                    chain.proceed(builder.build())
                }
                .build()
        }

        fun createIptvDataSourceFactory(): DataSource.Factory {
            return OkHttpDataSource.Factory(sharedOkHttpClient)
                .setUserAgent(USER_AGENT)
        }

        fun createExoPlayer(context: Context): ExoPlayer {
            val dataSourceFactory = createIptvDataSourceFactory()
            val mediaSourceFactory = DefaultMediaSourceFactory(context)
                .setDataSourceFactory(dataSourceFactory)

            val loadControl = DefaultLoadControl.Builder()
                .setBufferDurationsMs(
                    /* minBufferMs = */ 10_000,
                    /* maxBufferMs = */ 45_000,
                    /* bufferForPlaybackMs = */ 1_500,
                    /* bufferForPlaybackAfterRebufferMs = */ 3_000,
                )
                .build()

            val audioAttributes = AudioAttributes.Builder()
                .setUsage(C.USAGE_MEDIA)
                .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
                .build()

            return ExoPlayer.Builder(context)
                .setMediaSourceFactory(mediaSourceFactory)
                .setLoadControl(loadControl)
                .setAudioAttributes(audioAttributes, /* handleAudioFocus = */ true)
                .setHandleAudioBecomingNoisy(true)
                .build()
        }
    }
}
