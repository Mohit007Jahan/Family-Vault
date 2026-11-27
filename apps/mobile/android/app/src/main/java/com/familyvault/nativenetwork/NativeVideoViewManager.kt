package com.familyvault.nativenetwork

import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp

/**
 * NativeVideoViewManager:
 * Exposes NativeVideoView to React Native as <NativeVideoView streamType="remote" | "local" />
 * Directly bridges hardware-accelerated TextureView to React Native without Base64 serialization.
 */
class NativeVideoViewManager : SimpleViewManager<NativeVideoView>() {
    override fun getName(): String = "NativeVideoView"

    override fun createViewInstance(reactContext: ThemedReactContext): NativeVideoView {
        return NativeVideoView(reactContext)
    }

    @ReactProp(name = "streamType")
    fun setStreamType(view: NativeVideoView, streamType: String?) {
        view.streamType = streamType ?: "remote"
    }

    override fun onDropViewInstance(view: NativeVideoView) {
        super.onDropViewInstance(view)
        NativeVideoRegistry.unregisterView(view)
    }
}
