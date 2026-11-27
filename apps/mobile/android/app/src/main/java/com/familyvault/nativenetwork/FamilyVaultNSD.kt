package com.familyvault.nativenetwork

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import java.net.InetAddress

/**
 * Android Network Service Discovery (NSD) Driver
 * Performs privacy-preserving mDNS announcement and discovery over local Wi-Fi.
 * Never broadcasts emails, phone numbers, or user real names.
 */
class FamilyVaultNSD(private val context: Context) {

    private val nsdManager: NsdManager = context.getSystemService(Context.NSD_SERVICE) as NsdManager
    private val serviceType = "_familyvault._tcp."
    private var registeredServiceName: String? = null

    interface DiscoveryCallback {
        fun onPeerFound(peerId: String, host: InetAddress, port: Int)
        fun onPeerLost(peerId: String)
    }

    fun registerService(ephemeralToken: String, port: Int) {
        val serviceInfo = NsdServiceInfo().apply {
            serviceName = "fv-$ephemeralToken"
            serviceType = this@FamilyVaultNSD.serviceType
            setPort(port)
        }

        nsdManager.registerService(
            serviceInfo,
            NsdManager.PROTOCOL_DNS_SD,
            object : NsdManager.RegistrationListener {
                override fun onServiceRegistered(info: NsdServiceInfo) {
                    registeredServiceName = info.serviceName
                }
                override fun onRegistrationFailed(info: NsdServiceInfo, errorCode: Int) {}
                override fun onServiceUnregistered(info: NsdServiceInfo) {}
                override fun onUnregistrationFailed(info: NsdServiceInfo, errorCode: Int) {}
            }
        )
    }

    fun discoverServices(callback: DiscoveryCallback) {
        nsdManager.discoverServices(
            serviceType,
            NsdManager.PROTOCOL_DNS_SD,
            object : NsdManager.DiscoveryListener {
                override fun onDiscoveryStarted(regType: String) {}
                override fun onServiceFound(service: NsdServiceInfo) {
                    if (service.serviceType == serviceType && service.serviceName != registeredServiceName) {
                        nsdManager.resolveService(service, object : NsdManager.ResolveListener {
                            override fun onResolveFailed(serviceInfo: NsdServiceInfo, errorCode: Int) {}
                            override fun onServiceResolved(serviceInfo: NsdServiceInfo) {
                                callback.onPeerFound(
                                    serviceInfo.serviceName,
                                    serviceInfo.host,
                                    serviceInfo.port
                                )
                            }
                        })
                    }
                }
                override fun onServiceLost(service: NsdServiceInfo) {
                    callback.onPeerLost(service.serviceName)
                }
                override fun onDiscoveryStopped(serviceType: String) {}
                override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) {}
                override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) {}
            }
        )
    }
}
