package com.familyvault

import android.view.View
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ReactShadowNode
import com.facebook.react.uimanager.ViewManager

import com.familyvault.nativenetwork.NativeNetworkModule
import com.familyvault.nativenetwork.NativeVideoViewManager

class FamilyVaultNativePackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> {
        return listOf(
            NativeStorageModule(reactContext),
            NativeNetworkModule(reactContext)
        )
    }

    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> {
        return listOf(
            NativeVideoViewManager()
        )
    }
}
