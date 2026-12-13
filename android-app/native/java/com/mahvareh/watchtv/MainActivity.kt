package com.mahvareh.watchtv

import android.app.PictureInPictureParams
import android.app.UiModeManager
import android.content.Context
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Outline
import android.graphics.drawable.ColorDrawable
import android.os.Build
import android.os.Bundle
import android.util.Rational
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.ViewOutlineProvider
import android.view.WindowManager
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.widget.FrameLayout
import androidx.annotation.OptIn
import androidx.coordinatorlayout.widget.CoordinatorLayout
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import com.getcapacitor.BridgeActivity
import com.getcapacitor.BridgeWebChromeClient
import kotlin.math.roundToInt

/**
 * Single Activity for Mahvareh Online (Phone + Android TV, one APK).
 *
 * Preserves v1 behavior (native TV detection -> tv/index.html, HTML5
 * fullscreen custom view fallback, window.__mahvarehHandleBack on Back)
 * while hosting a hardware-accelerated AndroidX Media3 PlayerView behind
 * the transparent Capacitor WebView for HLS, DASH, HTTP, NO_CORS,
 * background playback, PiP, and native HLS recording.
 */
@OptIn(UnstableApi::class)
class MainActivity : BridgeActivity() {

    data class SafeInsets(
        val top: Int = 0,
        val bottom: Int = 0,
        val left: Int = 0,
        val right: Int = 0,
        val navMode: String = "none",
        val isFullscreen: Boolean = false,
    )

    private var playerContainer: FrameLayout? = null
    private var playerView: PlayerView? = null
    private var nativePlugin: NativeMediaPlugin? = null
    private var isNativeFullscreen = false
    private var isPlayerVisible = false
    private var isPlayerSessionActive = false
    private var currentSafeInsets = SafeInsets()

    // HTML5 fullscreen custom view fallback (for web <video> if ever used)
    private var customView: View? = null
    private var customViewCallback: WebChromeClient.CustomViewCallback? = null
    private var originalSystemUiVisibility: Int = 0

    val isAndroidTv: Boolean by lazy {
        val uiMode = getSystemService(Context.UI_MODE_SERVICE) as? UiModeManager
        if (uiMode != null && uiMode.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION) {
            true
        } else {
            packageManager.hasSystemFeature(PackageManager.FEATURE_LEANBACK)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        setTheme(R.style.AppTheme_NoActionBar)
        registerPlugin(NativeMediaPlugin::class.java)
        super.onCreate(savedInstanceState)

        configureEdgeToEdgeSystemBars()
        setupNativePlayerLayer()
        installFullscreenChromeClient()
        observeWindowInsets()

        if (isAndroidTv) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            applySystemUiVisibility(immersive = true)
            // Load the TV UI (D-pad zones) directly, matching v1 behavior.
            var appUrl = bridge?.appUrl
            if (appUrl != null) {
                if (!appUrl.endsWith("/")) appUrl += "/"
                bridge?.webView?.loadUrl(appUrl + "tv/index.html")
            }
        }
    }

    override fun onResume() {
        super.onResume()
        if (isAndroidTv || isNativeFullscreen) {
            applySystemUiVisibility(immersive = true)
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus && (isAndroidTv || isNativeFullscreen)) {
            applySystemUiVisibility(immersive = true)
        }
    }

    fun registerNativeMediaPlugin(plugin: NativeMediaPlugin) {
        nativePlugin = plugin
        plugin.emitInsetsChanged(currentSafeInsets)
    }

    fun getCurrentSafeInsets(): SafeInsets = currentSafeInsets

    private fun configureEdgeToEdgeSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val lp = window.attributes
            lp.layoutInDisplayCutoutMode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
            } else {
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
            window.attributes = lp
        }
        if (Build.VERSION.SDK_INT < 35) {
            @Suppress("DEPRECATION")
            window.statusBarColor = Color.TRANSPARENT
            @Suppress("DEPRECATION")
            window.navigationBarColor = Color.TRANSPARENT
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.isStatusBarContrastEnforced = false
            window.isNavigationBarContrastEnforced = false
        }
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.isAppearanceLightStatusBars = false
        controller.isAppearanceLightNavigationBars = false
        controller.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
    }

    private fun observeWindowInsets() {
        val root = window.decorView
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, windowInsets ->
            val density = resources.displayMetrics.density.coerceAtLeast(1f)
            val barsAndCutout = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout(),
            )
            val navBars = windowInsets.getInsets(WindowInsetsCompat.Type.navigationBars())
            val systemGestures = windowInsets.getInsets(WindowInsetsCompat.Type.systemGestures())
            val navVisible = windowInsets.isVisible(WindowInsetsCompat.Type.navigationBars())
            val immersive = isNativeFullscreen || isAndroidTv

            val rawTop = if (isNativeFullscreen) 0 else barsAndCutout.top
            val rawBottom = if (isNativeFullscreen) 0 else barsAndCutout.bottom
            val rawLeft = if (isNativeFullscreen) 0 else barsAndCutout.left
            val rawRight = if (isNativeFullscreen) 0 else barsAndCutout.right

            val navMode = detectNavMode(
                navVisible = navVisible,
                navBottomPx = navBars.bottom,
                navLeftPx = navBars.left,
                navRightPx = navBars.right,
                gestureLeftPx = systemGestures.left,
                gestureRightPx = systemGestures.right,
                density = density,
                immersive = immersive,
            )

            val next = SafeInsets(
                top = (rawTop / density).roundToInt().coerceAtLeast(0),
                bottom = (rawBottom / density).roundToInt().coerceAtLeast(0),
                left = (rawLeft / density).roundToInt().coerceAtLeast(0),
                right = (rawRight / density).roundToInt().coerceAtLeast(0),
                navMode = navMode,
                isFullscreen = isNativeFullscreen,
            )

            if (next != currentSafeInsets) {
                currentSafeInsets = next
                nativePlugin?.emitInsetsChanged(next)
            }

            ViewCompat.onApplyWindowInsets(view, windowInsets)
        }
        ViewCompat.requestApplyInsets(root)
    }

    private fun detectNavMode(
        navVisible: Boolean,
        navBottomPx: Int,
        navLeftPx: Int,
        navRightPx: Int,
        gestureLeftPx: Int,
        gestureRightPx: Int,
        density: Float,
        immersive: Boolean,
    ): String {
        if (immersive || !navVisible) return "none"
        val bottomDp = navBottomPx / density
        val sideNavDp = maxOf(navLeftPx, navRightPx) / density
        val sideGestureDp = maxOf(gestureLeftPx, gestureRightPx) / density
        if (sideNavDp >= 36f) return "three-button"
        if (bottomDp >= 40f && sideGestureDp == 0f) return "three-button"
        if (bottomDp > 0f && (sideGestureDp > 0f || bottomDp < 40f)) return "gesture"
        if (bottomDp >= 40f) return "three-button"
        return "none"
    }

    private fun buildParentLayoutParams(
        parent: ViewGroup,
        width: Int,
        height: Int,
        leftMargin: Int = 0,
        topMargin: Int = 0,
    ): ViewGroup.LayoutParams {
        return when (parent) {
            is CoordinatorLayout -> CoordinatorLayout.LayoutParams(width, height).apply {
                this.gravity = Gravity.TOP or Gravity.LEFT
                this.leftMargin = leftMargin
                this.topMargin = topMargin
            }
            is FrameLayout -> FrameLayout.LayoutParams(width, height).apply {
                this.gravity = Gravity.TOP or Gravity.LEFT
                this.leftMargin = leftMargin
                this.topMargin = topMargin
            }
            else -> ViewGroup.MarginLayoutParams(width, height).apply {
                this.leftMargin = leftMargin
                this.topMargin = topMargin
            }
        }
    }

    private fun setupNativePlayerLayer() {
        val webView = bridge?.webView ?: return
        val appBg = Color.parseColor("#0d0d0f")
        window.setBackgroundDrawable(ColorDrawable(appBg))
        window.decorView.setBackgroundColor(appBg)
        webView.setBackgroundColor(Color.TRANSPARENT)
        webView.isVerticalScrollBarEnabled = false
        webView.isHorizontalScrollBarEnabled = false
        webView.overScrollMode = View.OVER_SCROLL_NEVER
        runCatching { webView.settings.textZoom = 100 }

        val parent = webView.parent as? ViewGroup ?: return
        parent.setBackgroundColor(appBg)
        val webViewIndex = parent.indexOfChild(webView)

        val container = FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
            // Never steal touches: inline phone playback places this
            // ABOVE the WebView in exactly the video rect, and taps
            // must fall through to the page (fullscreen button etc.).
            isClickable = false
            isFocusable = false
            visibility = View.GONE
            layoutParams = buildParentLayoutParams(
                parent = parent,
                width = ViewGroup.LayoutParams.MATCH_PARENT,
                height = ViewGroup.LayoutParams.MATCH_PARENT,
            )
        }

        // Inflate PlayerView with app:surface_type="texture_view" so hardware-decoded video
        // renders cleanly behind the transparent WebView with no SurfaceView z-order issues.
        val pv = layoutInflater.inflate(R.layout.native_player_view, container, false) as PlayerView
        container.addView(
            pv,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            ),
        )
        parent.addView(container, webViewIndex.coerceAtLeast(0))
        playerContainer = container
        playerView = pv
    }

    // Preserve v1 HTML5 fullscreen support when WebView <video> fallback is used.
    private fun installFullscreenChromeClient() {
        val b = bridge ?: return
        val webView = b.webView ?: return
        webView.webChromeClient = object : BridgeWebChromeClient(b) {
            override fun onShowCustomView(view: View, callback: CustomViewCallback) {
                if (customView != null) {
                    callback.onCustomViewHidden()
                    return
                }
                customView = view
                customViewCallback = callback
                val decor = window.decorView as FrameLayout
                @Suppress("DEPRECATION")
                originalSystemUiVisibility = decor.systemUiVisibility
                decor.addView(
                    customView,
                    FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT,
                    ),
                )
                webView.visibility = View.GONE
                window.addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN)
                applySystemUiVisibility(immersive = true)
            }

            override fun onHideCustomView() {
                hideCustomView()
            }
        }
    }

    private fun hideCustomView() {
        val view = customView ?: return
        val decor = window.decorView as FrameLayout
        decor.removeView(view)
        customView = null
        bridge?.webView?.visibility = View.VISIBLE
        window.clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN)
        @Suppress("DEPRECATION")
        decor.systemUiVisibility = originalSystemUiVisibility
        customViewCallback?.onCustomViewHidden()
        customViewCallback = null
    }

    fun attachPlayer(player: Player?) {
        runOnUiThread {
            if (player != null) {
                isPlayerSessionActive = true
            }
            playerView?.player = player
        }
    }

    fun setPlayerSurfaceBounds(
        x: Int,
        y: Int,
        width: Int,
        height: Int,
        visible: Boolean,
        fullscreen: Boolean,
        behindWebView: Boolean = true,
    ) {
        runOnUiThread {
            val container = playerContainer ?: return@runOnUiThread
            isPlayerVisible = visible
            if (!visible) {
                container.visibility = View.GONE
                return@runOnUiThread
            }
            val parent = container.parent as? ViewGroup ?: return@runOnUiThread
            val isFullBounds = fullscreen || isAndroidTv || width <= 0 || height <= 0
            val lp = if (isFullBounds) {
                buildParentLayoutParams(
                    parent = parent,
                    width = ViewGroup.LayoutParams.MATCH_PARENT,
                    height = ViewGroup.LayoutParams.MATCH_PARENT,
                )
            } else {
                val webView = bridge?.webView
                val offsetX = webView?.left ?: 0
                val offsetY = webView?.top ?: 0
                buildParentLayoutParams(
                    parent = parent,
                    width = width,
                    height = height,
                    leftMargin = offsetX + x,
                    topMargin = offsetY + y,
                )
            }
            if (isFullBounds) {
                container.clipToOutline = false
                container.outlineProvider = ViewOutlineProvider.BACKGROUND
            } else {
                val radiusPx = 14f * resources.displayMetrics.density
                container.outlineProvider = object : ViewOutlineProvider() {
                    override fun getOutline(view: View, outline: Outline) {
                        outline.setRoundRect(0, 0, view.width, view.height, radiusPx)
                    }
                }
                container.clipToOutline = true
            }
            container.layoutParams = lp
            // Inline phone playback: native view ABOVE the WebView in
            // exactly the video rect. Behind a transparent WebView the
            // TextureView composited black on Reza's Nokia (2026-12-13)
            // even though ExoPlayer reported playing. Fullscreen/TV
            // stay behind so WebView controls overlay the video.
            val webView = bridge?.webView
            if (webView != null && webView.parent === parent) {
                val targetIndex = if (behindWebView) {
                    parent.indexOfChild(webView)
                } else {
                    parent.childCount - 1
                }
                if (parent.indexOfChild(container) != targetIndex) {
                    parent.removeView(container)
                    parent.addView(container, targetIndex.coerceIn(0, parent.childCount))
                }
            }
            container.visibility = View.VISIBLE
            container.requestLayout()
            if (fullscreen || isAndroidTv) {
                applySystemUiVisibility(immersive = true)
            }
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    fun setPlayerResizeMode(mode: String) {
        runOnUiThread {
            val pv = playerView ?: return@runOnUiThread
            pv.resizeMode = when (mode.lowercase()) {
                "zoom", "cover" -> AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                "fill", "stretch" -> AspectRatioFrameLayout.RESIZE_MODE_FILL
                else -> AspectRatioFrameLayout.RESIZE_MODE_FIT
            }
        }
    }

    fun setPlayerSurfaceVisible(visible: Boolean) {
        runOnUiThread {
            isPlayerVisible = visible
            playerContainer?.visibility = if (visible) View.VISIBLE else View.GONE
        }
    }

    fun hidePlayerSurface() {
        runOnUiThread {
            isPlayerSessionActive = false
            isPlayerVisible = false
            playerContainer?.visibility = View.GONE
            if (isNativeFullscreen) {
                setNativeFullscreen(false)
            }
            if (!isAndroidTv) {
                window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
        }
    }

    fun setNativeFullscreen(fullscreen: Boolean) {
        isNativeFullscreen = fullscreen
        if (!isAndroidTv) {
            requestedOrientation = if (fullscreen) {
                ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            } else {
                ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
            }
        }
        applySystemUiVisibility(fullscreen || isAndroidTv)
        ViewCompat.requestApplyInsets(window.decorView)
        if (fullscreen && isPlayerVisible) {
            setPlayerSurfaceBounds(0, 0, 0, 0, visible = true, fullscreen = true)
        }
    }

    private fun applySystemUiVisibility(immersive: Boolean) {
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        controller.isAppearanceLightStatusBars = false
        controller.isAppearanceLightNavigationBars = false
        if (immersive) {
            controller.hide(WindowInsetsCompat.Type.systemBars())
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
                @Suppress("DEPRECATION")
                window.decorView.systemUiVisibility = (
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        or View.SYSTEM_UI_FLAG_FULLSCREEN
                    )
            }
        } else {
            controller.show(WindowInsetsCompat.Type.systemBars())
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
                @Suppress("DEPRECATION")
                window.decorView.systemUiVisibility = (
                    View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    )
            }
        }
    }

    fun enterNativePip(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || isAndroidTv) return false
        if (!packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)) return false
        return runCatching {
            val params = PictureInPictureParams.Builder()
                .setAspectRatio(Rational(16, 9))
                .build()
            enterPictureInPictureMode(params)
        }.getOrDefault(false)
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (!isAndroidTv && nativePlugin?.isActivelyPlayingVideo() == true) {
            enterNativePip()
        }
    }

    override fun onPictureInPictureModeChanged(
        isInPictureInPictureMode: Boolean,
        newConfig: Configuration,
    ) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        bridge?.webView?.visibility = if (isInPictureInPictureMode) View.GONE else View.VISIBLE
        if (isInPictureInPictureMode && isPlayerVisible) {
            setPlayerSurfaceBounds(0, 0, 0, 0, visible = true, fullscreen = true)
        }
        nativePlugin?.emitPipChanged(isInPictureInPictureMode)
    }

    // Back = exit native fullscreen or HTML5 custom view first; otherwise
    // delegate to v1's window.__mahvarehHandleBack() so one Back press
    // steps back inside the app and exits only at the root.
    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (isNativeFullscreen) {
            setNativeFullscreen(false)
            nativePlugin?.emitFullscreenChanged(false)
            return
        }
        if (customView != null) {
            hideCustomView()
            return
        }
        val webView: WebView? = bridge?.webView
        if (webView == null) {
            @Suppress("DEPRECATION")
            super.onBackPressed()
            return
        }
        webView.evaluateJavascript(
            "(window.__mahvarehHandleBack && window.__mahvarehHandleBack()) ? '1' : '0'",
        ) { value ->
            if (value == null || !value.contains("1")) {
                @Suppress("DEPRECATION")
                super.onBackPressed()
            }
        }
    }

    // Forward hardware TV remote media/channel keys reliably to JS without
    // interfering with v1's tested WebView D-pad & IME handling.
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.action == KeyEvent.ACTION_DOWN) {
            val mapped = when (event.keyCode) {
                KeyEvent.KEYCODE_CHANNEL_UP -> "CHANNEL_UP"
                KeyEvent.KEYCODE_CHANNEL_DOWN -> "CHANNEL_DOWN"
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> "MEDIA_PLAY_PAUSE"
                KeyEvent.KEYCODE_MEDIA_PLAY -> "MEDIA_PLAY"
                KeyEvent.KEYCODE_MEDIA_PAUSE -> "MEDIA_PAUSE"
                KeyEvent.KEYCODE_MEDIA_STOP -> "MEDIA_STOP"
                else -> null
            }
            if (mapped != null) {
                nativePlugin?.emitRemoteKey(mapped)
                return true
            }
        }
        return super.dispatchKeyEvent(event)
    }

    override fun onDestroy() {
        playerView?.player = null
        super.onDestroy()
    }
}
