package com.familyvault.nativenetwork

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.wifi.WifiManager
import android.os.Build
import android.util.Log
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioDeviceInfo
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import android.media.AudioAttributes
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.NoiseSuppressor
import android.media.audiofx.AutomaticGainControl
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import org.json.JSONObject
import org.json.JSONArray
import java.io.BufferedReader
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.security.MessageDigest
import java.net.*
import java.util.Locale
import android.Manifest
import android.content.pm.PackageManager
import android.graphics.ImageFormat
import android.hardware.camera2.*
import android.media.ImageReader
import android.os.Handler
import android.os.HandlerThread
import android.util.Base64
import androidx.core.content.ContextCompat
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException

/**
 * FamilyVault Native P2P Socket & Discovery Engine
 * 100% Zero-Cloud, Local-First, Zero-Dependency Android Transport Module.
 *
 * Implements:
 * 1. Background TCP ServerSocket on LAN/Wi-Fi/Hotspot for reliable encrypted envelope delivery (multi-line JSON support).
 * 2. Background UDP Broadcast Beacon & Receiver for instant peer discovery on Wi-Fi subnet.
 * 3. Automatic Wi-Fi MulticastLock handling (non-reference counted) to prevent battery-saver packet drop.
 * 4. High-performance asynchronous TCP packet delivery to discovered peer IPs.
 * 5. LifecycleEventListener lifecycle management to clean up sockets and prevent bind collisions.
 */
class NativeNetworkModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext), LifecycleEventListener {

    private val TAG = "FamilyVaultP2P"
    @Volatile
    private var executor: ExecutorService = Executors.newCachedThreadPool()

    @Synchronized
    private fun getExecutor(): ExecutorService {
        if (executor.isShutdown || executor.isTerminated) {
            try {
                executor = Executors.newCachedThreadPool()
            } catch (t: Throwable) {
                Log.w(TAG, "Failed to initialize thread pool:", t)
            }
        }
        return executor
    }

    @Synchronized
    private fun safeExecute(task: Runnable) {
        val safeRunnable = Runnable {
            try {
                task.run()
            } catch (t: Throwable) {
                Log.w(TAG, "Uncaught exception in safeExecute task:", t)
            }
        }
        try {
            getExecutor().execute(safeRunnable)
        } catch (re: RejectedExecutionException) {
            synchronized(this) {
                try {
                    executor = Executors.newCachedThreadPool()
                    executor.execute(safeRunnable)
                } catch (t: Throwable) {
                    Log.w(TAG, "Failed to execute task after executor recreation:", t)
                }
            }
        } catch (t: Throwable) {
            Log.w(TAG, "Failed to dispatch background task:", t)
        }
    }

    private var serverSocket: ServerSocket? = null
    private var fileServerSocket: ServerSocket? = null
    private val fileServerPort = 45680
    private var udpSocket: DatagramSocket? = null
    private var multicastLock: WifiManager.MulticastLock? = null
    private var wifiLock: WifiManager.WifiLock? = null
    private var wakeLock: android.os.PowerManager.WakeLock? = null

    @Volatile
    private var isRunning = false
    private var wasRunningBeforePause = false

    private var localPeerId: String = ""
    private var localTcpPort: Int = 45679
    private var requestedTcpPort: Int = 45679
    private val discoveryUdpPort = 45678

    private var activeFamilyId: String = ""
    private var activeFamilyName: String = ""
    private var activeInviteNonce: String = ""
    private var activeDeviceId: String = ""
    private var activeUserId: String = ""
    private var activeUserName: String = ""
    private var activeUserNickname: String = ""
    private var activeRole: String = "MEMBER"

    private data class PeerRecord(
        val peerId: String,
        val deviceId: String = "",
        val userId: String = "",
        val userName: String = "",
        val userNickname: String = "",
        val role: String = "MEMBER",
        val ip: String,
        val tcpPort: Int,
        val deviceName: String,
        val familyId: String,
        val familyName: String,
        val inviteNonce: String,
        val lastSeenEpoch: Long
    )

    private val knownPeers = ConcurrentHashMap<String, PeerRecord>()

    // =========================================================================
    // Zero-Cloud Embedded Phone WebSocket Relay Engine (RFC 6455)
    // =========================================================================
    private class WebSocketRelayClient(
        val socket: Socket,
        val output: OutputStream,
        var roomId: String? = null,
        var peerId: String? = null,
        var metadata: JSONObject? = null,
        var onDisconnect: (() -> Unit)? = null
    ) {
        fun sendFrame(text: String) {
            try {
                sendWebSocketFrame(output, text)
            } catch (ignored: Exception) {
                try { socket.close() } catch (e: Exception) {}
                try { onDisconnect?.invoke() } catch (e: Exception) {}
            }
        }
    }

    private val relayRooms = ConcurrentHashMap<String, ConcurrentHashMap<String, WebSocketRelayClient>>()
    private val relayInvites = ConcurrentHashMap<String, Pair<JSONObject, Long>>()

    companion object {
        private const val WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

        private fun sendWebSocketFrame(output: OutputStream, text: String) {
            synchronized(output) {
                val payload = text.toByteArray(Charsets.UTF_8)
                val len = payload.size
                val bos = ByteArrayOutputStream()
                bos.write(0x81) // FIN = 1, Opcode = 1 (Text frame)
                if (len < 126) {
                    bos.write(len)
                } else if (len <= 65535) {
                    bos.write(126)
                    bos.write((len shr 8) and 0xFF)
                    bos.write(len and 0xFF)
                } else {
                    bos.write(127)
                    val l = len.toLong()
                    for (i in 7 downTo 0) {
                        bos.write(((l shr (i * 8)) and 0xFF).toInt())
                    }
                }
                bos.write(payload)
                output.write(bos.toByteArray())
                output.flush()
            }
        }

        private fun sendWebSocketPong(output: OutputStream, payload: ByteArray) {
            synchronized(output) {
                try {
                    val bos = ByteArrayOutputStream()
                    bos.write(0x8A) // FIN = 1, Pong opcode = 0x0A
                    bos.write(payload.size and 0x7F)
                    bos.write(payload)
                    output.write(bos.toByteArray())
                    output.flush()
                } catch (ignored: Exception) {}
            }
        }
    }

    init {
        reactContext.addLifecycleEventListener(this)
    }

    override fun getName(): String = "NativeNetworkModule"

    private fun sendEvent(eventName: String, params: Any?) {
        try {
            if (reactContext.hasActiveReactInstance()) {
                reactContext
                    .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    .emit(eventName, params)
            }
        } catch (e: Exception) {
            Log.w(TAG, "Failed to send event: $eventName", e)
        }
    }

    private fun acquireNetworkLocks() {
        acquireMulticastLock()
        try {
            if (wifiLock == null) {
                val wifiManager = reactContext.applicationContext
                    .getSystemService(Context.WIFI_SERVICE) as? WifiManager
                if (wifiManager != null) {
                    val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                    } else {
                        WifiManager.WIFI_MODE_FULL_HIGH_PERF
                    }
                    wifiLock = wifiManager.createWifiLock(mode, "FamilyVaultWifiLock").apply {
                        setReferenceCounted(false)
                    }
                }
            }
            if (wifiLock?.isHeld == false) {
                wifiLock?.acquire()
                Log.d(TAG, "Acquired Wi-Fi Lock")
            }
        } catch (e: Exception) {
            Log.w(TAG, "WifiLock acquisition warning:", e)
        }
        try {
            if (wakeLock == null) {
                val powerManager = reactContext.applicationContext
                    .getSystemService(Context.POWER_SERVICE) as? android.os.PowerManager
                wakeLock = powerManager?.newWakeLock(
                    android.os.PowerManager.PARTIAL_WAKE_LOCK,
                    "FamilyVault::NetworkWakeLock"
                )?.apply {
                    setReferenceCounted(false)
                }
            }
            if (wakeLock?.isHeld == false) {
                wakeLock?.acquire(3600000L) // 1 hour max safety limit
                Log.d(TAG, "Acquired partial WakeLock for background networking")
            }
        } catch (e: Exception) {
            Log.w(TAG, "WakeLock acquisition warning:", e)
        }
    }

    private fun releaseNetworkLocks() {
        releaseMulticastLock()
        try {
            if (wifiLock?.isHeld == true) {
                wifiLock?.release()
                Log.d(TAG, "Released Wi-Fi Lock")
            }
        } catch (ignored: Exception) {}
        try {
            if (wakeLock?.isHeld == true) {
                wakeLock?.release()
                Log.d(TAG, "Released WakeLock")
            }
        } catch (ignored: Exception) {}
    }

    private fun acquireMulticastLock() {
        try {
            if (multicastLock == null) {
                val wifiManager = reactContext.applicationContext
                    .getSystemService(Context.WIFI_SERVICE) as? WifiManager
                if (wifiManager != null) {
                    multicastLock = wifiManager.createMulticastLock("FamilyVaultMulticastLock").apply {
                        setReferenceCounted(false)
                    }
                }
            }
            if (multicastLock?.isHeld == false) {
                multicastLock?.acquire()
                Log.d(TAG, "Acquired Wi-Fi MulticastLock")
            }
        } catch (e: Exception) {
            Log.w(TAG, "MulticastLock acquisition warning:", e)
        }
    }

    private fun releaseMulticastLock() {
        try {
            if (multicastLock?.isHeld == true) {
                multicastLock?.release()
                Log.d(TAG, "Released Wi-Fi MulticastLock")
            }
        } catch (e: Exception) {
            Log.w(TAG, "MulticastLock release warning:", e)
        }
    }

    private fun bindSocketToWifiIfAvailable(socket: Socket) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                val connMgr = reactContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
                if (connMgr != null) {
                    for (network in connMgr.allNetworks) {
                        val caps = connMgr.getNetworkCapabilities(network) ?: continue
                        if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                            network.bindSocket(socket)
                            break
                        }
                    }
                }
            } catch (ignored: Exception) {}
        }
    }

    private fun bindDatagramSocketToWifiIfAvailable(socket: DatagramSocket) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                val connMgr = reactContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
                if (connMgr != null) {
                    for (network in connMgr.allNetworks) {
                        val caps = connMgr.getNetworkCapabilities(network) ?: continue
                        if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                            network.bindSocket(socket)
                            break
                        }
                    }
                }
            } catch (ignored: Exception) {}
        }
    }

    private fun getDeviceIpAddress(): String {
        try {
            val interfaces = NetworkInterface.getNetworkInterfaces() ?: return "127.0.0.1"
            val candidateIps = mutableListOf<Pair<String, String>>()

            while (interfaces.hasMoreElements()) {
                val intf = interfaces.nextElement()
                if (intf.isLoopback || !intf.isUp) continue
                val name = intf.name.lowercase()
                // Skip cellular, tunnel, VPN, loopback, and virtual interfaces
                if (name.startsWith("rmnet") || name.startsWith("tun") || name.startsWith("dummy") ||
                    name.startsWith("lo") || name.startsWith("p2p-p2p0")) {
                    continue
                }
                val addrs = intf.inetAddresses
                while (addrs.hasMoreElements()) {
                    val addr = addrs.nextElement()
                    if (!addr.isLoopbackAddress && addr is Inet4Address) {
                        val host = addr.hostAddress ?: continue
                        candidateIps.add(Pair(name, host))
                    }
                }
            }

            // Priority 1: wlan* or ap* or softap*
            val wifiIp = candidateIps.firstOrNull {
                it.first.startsWith("wlan") || it.first.startsWith("ap") || it.first.startsWith("softap")
            }
            if (wifiIp != null) return wifiIp.second

            // Priority 2: ethernet
            val ethIp = candidateIps.firstOrNull { it.first.startsWith("eth") }
            if (ethIp != null) return ethIp.second

            // Priority 3: any non-filtered interface
            if (candidateIps.isNotEmpty()) {
                return candidateIps.first().second
            }

            // Priority 4 (Fallback for Cellular/Hotspot/Other): non-loopback IPv4 on any interface
            val fallbackInterfaces = NetworkInterface.getNetworkInterfaces()
            while (fallbackInterfaces != null && fallbackInterfaces.hasMoreElements()) {
                val fIntf = fallbackInterfaces.nextElement()
                if (fIntf.isLoopback || !fIntf.isUp) continue
                val fAddrs = fIntf.inetAddresses
                while (fAddrs.hasMoreElements()) {
                    val fAddr = fAddrs.nextElement()
                    if (!fAddr.isLoopbackAddress && fAddr is Inet4Address) {
                        val host = fAddr.hostAddress
                        if (host != null && host != "127.0.0.1") return host
                    }
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "Error resolving IP address:", e)
        }
        return "127.0.0.1"
    }

    private fun getSubnetBroadcastAddresses(): List<InetAddress> {
        val list = mutableListOf<InetAddress>()
        try {
            val interfaces = NetworkInterface.getNetworkInterfaces()
            while (interfaces != null && interfaces.hasMoreElements()) {
                val intf = interfaces.nextElement()
                if (intf.isLoopback || !intf.isUp) continue
                val name = intf.name.lowercase()
                if (name.startsWith("rmnet") || name.startsWith("dummy") || name.startsWith("lo")) continue
                for (addr in intf.interfaceAddresses) {
                    val bcast = addr.broadcast
                    if (bcast != null && bcast is Inet4Address && !bcast.isLoopbackAddress) {
                        if (!list.contains(bcast)) {
                            list.add(bcast)
                        }
                    }
                }
            }
        } catch (ignored: Exception) {}

        try {
            val wifiMgr = reactContext.applicationContext
                .getSystemService(Context.WIFI_SERVICE) as? WifiManager
            val dhcp = wifiMgr?.dhcpInfo
            if (dhcp != null && dhcp.netmask != 0) {
                val broadcast = (dhcp.ipAddress and dhcp.netmask) or dhcp.netmask.inv()
                val bytes = ByteArray(4) { i -> (broadcast shr (i * 8)).toByte() }
                val candidate = InetAddress.getByAddress(bytes)
                if (candidate is Inet4Address && !candidate.isLoopbackAddress && !list.contains(candidate)) {
                    list.add(candidate)
                }
            }
        } catch (ignored: Exception) {}

        return list
    }

    private fun findLocalAddressForTarget(targetHost: String): InetAddress? {
        try {
            val targetAddr = InetAddress.getByName(targetHost)
            val interfaces = NetworkInterface.getNetworkInterfaces() ?: return null
            while (interfaces.hasMoreElements()) {
                val intf = interfaces.nextElement()
                if (!intf.isUp || intf.isLoopback) continue
                val name = intf.name.lowercase()
                if (name.startsWith("rmnet") || name.startsWith("lo") || name.startsWith("dummy")) continue
                for (ifAddr in intf.interfaceAddresses) {
                    val addr = ifAddr.address
                    if (addr is Inet4Address && !addr.isLoopbackAddress) {
                        val targetBytes = targetAddr.address
                        val ifBytes = addr.address
                        val prefix = ifAddr.networkPrefixLength.toInt()
                        if (isInSameSubnet(targetBytes, ifBytes, prefix)) {
                            return addr
                        }
                    }
                }
            }
        } catch (ignored: Exception) {}
        return null
    }

    private fun isInSameSubnet(ip1: ByteArray, ip2: ByteArray, prefix: Int): Boolean {
        if (ip1.size != 4 || ip2.size != 4) return false
        val p = if (prefix in 1..32) prefix else 24
        val fullBytes = p / 8
        for (i in 0 until fullBytes) {
            if (ip1[i] != ip2[i]) return false
        }
        val remainder = p % 8
        if (remainder > 0 && fullBytes < 4) {
            val mask = (0xFF shl (8 - remainder)) and 0xFF
            if ((ip1[fullBytes].toInt() and mask) != (ip2[fullBytes].toInt() and mask)) {
                return false
            }
        }
        return true
    }

    private fun getSubnetBroadcastAddress(): InetAddress {
        val addrs = getSubnetBroadcastAddresses()
        if (addrs.isNotEmpty()) {
            return addrs.first()
        }
        return try {
            InetAddress.getByName("255.255.255.255")
        } catch (e: Exception) {
            InetAddress.getLocalHost()
        }
    }

    private fun isWifiApEnabled(): Boolean {
        return isHotspotInterfaceActive()
    }

    private fun isHotspotInterfaceActive(): Boolean {
        try {
            val interfaces = NetworkInterface.getNetworkInterfaces() ?: return false
            while (interfaces.hasMoreElements()) {
                val intf = interfaces.nextElement()
                if (!intf.isUp || intf.isLoopback) continue
                val name = intf.name.lowercase()
                if (name.startsWith("ap") || name.startsWith("softap") ||
                    name.startsWith("rndis") || name.startsWith("swlan")) {
                    return true
                }
            }
        } catch (e: Exception) {}
        return false
    }

    private fun detectSystemNetworkType(): String {
        return try {
            if (isWifiApEnabled() || isHotspotInterfaceActive()) {
                return "HOTSPOT"
            }
            val connMgr = reactContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
                ?: return "OFFLINE"

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                // Check all networks for active Wi-Fi capability
                for (network in connMgr.allNetworks) {
                    val caps = connMgr.getNetworkCapabilities(network) ?: continue
                    if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                        return "WIFI"
                    }
                }
                val activeNetwork = connMgr.activeNetwork
                if (activeNetwork != null) {
                    val caps = connMgr.getNetworkCapabilities(activeNetwork)
                    if (caps != null) {
                        when {
                            caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> return "WIFI"
                            caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> return "CELLULAR"
                            caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> return "ETHERNET"
                            caps.hasTransport(NetworkCapabilities.TRANSPORT_BLUETOOTH) -> return "BLUETOOTH"
                        }
                    }
                }
            } else {
                @Suppress("DEPRECATION")
                val netInfo = connMgr.activeNetworkInfo
                if (netInfo != null && netInfo.isConnected) {
                    when (netInfo.type) {
                        ConnectivityManager.TYPE_WIFI -> return "WIFI"
                        ConnectivityManager.TYPE_MOBILE -> return "CELLULAR"
                        ConnectivityManager.TYPE_BLUETOOTH -> return "BLUETOOTH"
                        else -> return "ONLINE"
                    }
                }
            }

            // Fallback: If device has an active Wi-Fi IP address on a local interface
            val ip = getDeviceIpAddress()
            if (ip != "127.0.0.1") {
                return "WIFI"
            }
            "OFFLINE"
        } catch (e: Exception) {
            "OFFLINE"
        }
    }

    @Synchronized
    private fun startSocketsInternal() {
        if (executor.isShutdown || executor.isTerminated) {
            try {
                executor = Executors.newCachedThreadPool()
            } catch (ignored: Throwable) {}
        }

        acquireNetworkLocks()
        val portToUse = if (requestedTcpPort > 0) requestedTcpPort else 45679

        // 1. Start TCP ServerSocket atomically
        if (serverSocket == null || serverSocket!!.isClosed) {
            val boundSocket = try {
                ServerSocket().apply {
                    reuseAddress = true
                    bind(InetSocketAddress(portToUse))
                }
            } catch (e: Exception) {
                Log.w(TAG, "Port $portToUse bind retry, fallback to ephemeral port", e)
                try {
                    ServerSocket(0)
                } catch (err: Exception) {
                    null
                }
            }
            if (boundSocket != null) {
                serverSocket = boundSocket
                localTcpPort = boundSocket.localPort
                isRunning = true
            }
        } else {
            isRunning = true
        }

        // Start dual-mode TCP + WebSocket ServerSocket acceptor loop
        try {
            serverSocket?.soTimeout = 2000
        } catch (_: Exception) {}
        safeExecute {
            while (isRunning && serverSocket != null && !serverSocket!!.isClosed) {
                try {
                    val client = serverSocket!!.accept()
                    safeExecute {
                        handleInboundConnection(client)
                    }
                } catch (e: java.net.SocketTimeoutException) {
                    continue
                } catch (e: Exception) {
                    if (!isRunning) break
                }
            }
        }

        // 1b. Start Dedicated TCP File Streaming ServerSocket on 45680
        try {
            fileServerSocket = ServerSocket(fileServerPort).apply {
                reuseAddress = true
                soTimeout = 2000
            }
            safeExecute {
                while (isRunning && fileServerSocket != null && !fileServerSocket!!.isClosed) {
                    try {
                        val client = fileServerSocket!!.accept()
                        safeExecute {
                            handleIncomingFileStream(client)
                        }
                    } catch (e: java.net.SocketTimeoutException) {
                        continue
                    } catch (e: Exception) {
                        if (!isRunning) break
                    }
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "File ServerSocket bind warning on $fileServerPort", e)
        }

        // 2. Start UDP Discovery Receiver & Beacon
        udpSocket = try {
            DatagramSocket(null).apply {
                reuseAddress = true
                broadcast = true
                bind(InetSocketAddress(discoveryUdpPort))
            }
        } catch (e: Exception) {
            Log.w(TAG, "Failed initial bind on $discoveryUdpPort, retrying explicit bind", e)
            try {
                DatagramSocket(discoveryUdpPort).apply {
                    broadcast = true
                    reuseAddress = true
                }
            } catch (e2: Exception) {
                Log.w(TAG, "Port $discoveryUdpPort unavailable, fallback to ephemeral port", e2)
                try {
                    DatagramSocket().apply {
                        broadcast = true
                    }
                } catch (ignored: Exception) {
                    null
                }
            }
        }
        udpSocket?.let { bindDatagramSocketToWifiIfAvailable(it) }

        // UDP receive thread with full 65507 byte buffer
        safeExecute {
            val buffer = ByteArray(65507)
            while (isRunning && udpSocket != null && !udpSocket!!.isClosed) {
                try {
                    val packet = DatagramPacket(buffer, buffer.size)
                    udpSocket!!.receive(packet)
                    val text = String(packet.data, 0, packet.length, Charsets.UTF_8)
                    val senderIp = packet.address.hostAddress ?: ""
                    val myIp = getDeviceIpAddress()

                    if (senderIp != "127.0.0.1") {
                        try {
                            val json = JSONObject(text)
                            if (json.optString("type") == "FV_DISCOVERY_BEACON") {
                                val pId = json.optString("peerId")
                                val devId = json.optString("deviceId", pId)
                                val uId = json.optString("userId", "")
                                val uName = json.optString("userName", "")
                                val uNick = json.optString("userNickname", "")
                                val uRole = json.optString("role", "MEMBER")
                                val tcpP = json.optInt("tcpPort", 45679)
                                val devName = json.optString("deviceName", "Family Device")

                                val isSelf = (pId.isNotEmpty() && pId == localPeerId) ||
                                             (devId.isNotEmpty() && activeDeviceId.isNotEmpty() && devId == activeDeviceId) ||
                                             (senderIp == myIp && (pId == localPeerId || devId == activeDeviceId))

                                if (pId.isNotEmpty() && !isSelf) {
                                    val now = System.currentTimeMillis()
                                    val famId = json.optString("familyId", "")
                                    val famName = json.optString("familyName", "")
                                    val invNonce = json.optString("inviteNonce", "")

                                    val record = PeerRecord(
                                        peerId = pId,
                                        deviceId = devId,
                                        userId = uId,
                                        userName = uName,
                                        userNickname = uNick,
                                        role = uRole,
                                        ip = senderIp,
                                        tcpPort = tcpP,
                                        deviceName = devName,
                                        familyId = famId,
                                        familyName = famName,
                                        inviteNonce = invNonce,
                                        lastSeenEpoch = now
                                    )
                                    knownPeers[pId] = record

                                    // Evict stale peers older than 60 seconds
                                    knownPeers.entries.removeIf { now - it.value.lastSeenEpoch > 60000 }

                                    val peerData = Arguments.createMap().apply {
                                        putString("peerId", pId)
                                        putString("deviceId", devId)
                                        putString("userId", uId)
                                        putString("userName", uName)
                                        putString("userNickname", uNick)
                                        putString("role", uRole)
                                        putString("ip", senderIp)
                                        putInt("tcpPort", tcpP)
                                        putString("deviceName", devName)
                                        putString("familyId", famId)
                                        putString("familyName", famName)
                                        putString("inviteNonce", invNonce)
                                        putDouble("lastSeenEpoch", now.toDouble())
                                    }
                                    sendEvent("onPeerDiscovered", peerData)
                                }
                            } else if (json.has("ciphertext") || json.has("action") || json.has("protocolVersion") || json.has("type")) {
                                val senderEphem = json.optString("senderEphemeralId", "")
                                val isSelfPacket = (senderEphem.isNotEmpty() && (senderEphem == activeDeviceId || senderEphem == localPeerId)) ||
                                                   (senderIp == myIp && senderEphem == activeDeviceId)
                                if (!isSelfPacket) {
                                    val eventData = Arguments.createMap().apply {
                                        putString("rawJson", text)
                                        putString("fromIp", senderIp)
                                        putInt("fromPort", packet.port)
                                    }
                                    sendEvent("onPacketReceived", eventData)
                                }
                            }
                        } catch (ignored: Exception) {}
                    }
                } catch (e: Exception) {
                    if (!isRunning) break
                }
            }
        }

        // 3. UDP Beacon broadcast loop (every 3.5 seconds)
        safeExecute {
            while (isRunning) {
                try {
                    broadcastBeaconInternal()
                    Thread.sleep(3500)
                } catch (e: InterruptedException) {
                    Thread.currentThread().interrupt()
                    break
                } catch (e: Exception) {
                    Log.w(TAG, "Beacon loop exception:", e)
                }
            }
        }
    }

    // =========================================================================
    // Dual-Mode Inbound Connection Handler (TCP JSON + RFC 6455 WebSocket)
    // =========================================================================
    private fun handleInboundConnection(client: Socket) {
        try {
            client.soTimeout = 8000
            val inStream = client.getInputStream()
            val outStream = client.getOutputStream()

            // Read the first line byte-by-byte without consuming subsequent frame bytes
            val firstLineBytes = ByteArrayOutputStream()
            var b: Int
            while (true) {
                b = inStream.read()
                if (b == -1) {
                    try { client.close() } catch (ignored: Exception) {}
                    return
                }
                if (b == 0x0A) break // LF
                if (b != 0x0D) { // Skip CR
                    firstLineBytes.write(b)
                }
                if (firstLineBytes.size() > 8192) {
                    try { client.close() } catch (ignored: Exception) {}
                    return
                }
            }
            val firstLine = firstLineBytes.toString("UTF-8").trim()

            if (firstLine.startsWith("GET ")) {
                // HTTP / WebSocket request!
                var secWebSocketKey: String? = null
                var isUpgradeWebsocket = false

                // Read subsequent HTTP headers until empty line (\r\n or \n)
                while (true) {
                    val headerBytes = ByteArrayOutputStream()
                    while (true) {
                        b = inStream.read()
                        if (b == -1) {
                            try { client.close() } catch (ignored: Exception) {}
                            return
                        }
                        if (b == 0x0A) break
                        if (b != 0x0D) {
                            headerBytes.write(b)
                        }
                        if (headerBytes.size() > 8192) {
                            try { client.close() } catch (ignored: Exception) {}
                            return
                        }
                    }
                    val headerLine = headerBytes.toString("UTF-8").trim()
                    if (headerLine.isEmpty()) break

                    val lower = headerLine.lowercase(Locale.ROOT)
                    if (lower.startsWith("sec-websocket-key:")) {
                        secWebSocketKey = headerLine.substringAfter(":").trim()
                    }
                    if (lower.startsWith("upgrade:") && lower.contains("websocket")) {
                        isUpgradeWebsocket = true
                    }
                }

                if (isUpgradeWebsocket && !secWebSocketKey.isNullOrEmpty()) {
                    val acceptKey = try {
                        val md = MessageDigest.getInstance("SHA-1")
                        val hash = md.digest((secWebSocketKey + WS_GUID).toByteArray(Charsets.UTF_8))
                        Base64.encodeToString(hash, Base64.NO_WRAP)
                    } catch (e: Exception) {
                        try { client.close() } catch (ignored: Exception) {}
                        return
                    }

                    val httpResp = "HTTP/1.1 101 Switching Protocols\r\n" +
                                   "Upgrade: websocket\r\n" +
                                   "Connection: Upgrade\r\n" +
                                   "Sec-WebSocket-Accept: $acceptKey\r\n\r\n"
                    outStream.write(httpResp.toByteArray(Charsets.UTF_8))
                    outStream.flush()

                    client.soTimeout = 120000 // 2-minute safety timeout to prevent thread hangs on dead peers
                    handleWebSocketSession(client, inStream, outStream)
                    return
                } else {
                    // Regular HTTP health check probe
                    val healthJson = JSONObject().apply {
                        put("status", "ONLINE")
                        put("server", "FamilyVault Embedded Phone Relay")
                        put("version", "2.0.0")
                        put("zeroKnowledge", true)
                        put("activeRooms", relayRooms.size)
                        put("timestamp", System.currentTimeMillis())
                    }.toString()

                    val httpResp = "HTTP/1.1 200 OK\r\n" +
                                   "Content-Type: application/json\r\n" +
                                   "Content-Length: ${healthJson.toByteArray(Charsets.UTF_8).size}\r\n" +
                                   "Connection: close\r\n\r\n" + healthJson
                    outStream.write(httpResp.toByteArray(Charsets.UTF_8))
                    outStream.flush()
                    try { client.close() } catch (ignored: Exception) {}
                    return
                }
            }

            // Raw TCP packet from LanSocketDriver
            val sb = StringBuilder()
            sb.append(firstLine).append("\n")
            val reader = BufferedReader(InputStreamReader(inStream, Charsets.UTF_8))
            var line: String?
            while (reader.readLine().also { line = it } != null) {
                sb.append(line).append("\n")
            }
            val text = sb.toString().trim()
            if (text.isNotEmpty()) {
                val eventData = Arguments.createMap().apply {
                    putString("rawJson", text)
                    putString("fromIp", client.inetAddress.hostAddress)
                    putInt("fromPort", client.port)
                }
                sendEvent("onPacketReceived", eventData)
            }
        } catch (e: Exception) {
            Log.w(TAG, "Client socket read error:", e)
        } finally {
            try { client.close() } catch (ignored: Exception) {}
        }
    }

    private fun handleWebSocketSession(client: Socket, inStream: InputStream, outStream: OutputStream) {
        var wsClient: WebSocketRelayClient? = null
        var currentRoomId: String? = null
        var currentPeerId: String? = null

        try {
            wsClient = WebSocketRelayClient(client, outStream)

            while (isRunning && !client.isClosed) {
                val b0 = inStream.read()
                if (b0 == -1) break
                val b1 = inStream.read()
                if (b1 == -1) break

                val fin = (b0 and 0x80) != 0
                val opcode = b0 and 0x0F
                val isMasked = (b1 and 0x80) != 0
                var payloadLen = (b1 and 0x7F).toLong()

                if (payloadLen == 126L) {
                    val b2 = inStream.read()
                    val b3 = inStream.read()
                    if (b2 == -1 || b3 == -1) break
                    payloadLen = ((b2 and 0xFF) shl 8 or (b3 and 0xFF)).toLong()
                } else if (payloadLen == 127L) {
                    var len = 0L
                    var readCount = 0
                    for (i in 0 until 8) {
                        val b = inStream.read()
                        if (b == -1) break
                        len = (len shl 8) or (b and 0xFF).toLong()
                        readCount++
                    }
                    if (readCount < 8) break
                    payloadLen = len
                }

                if (payloadLen > 10 * 1024 * 1024 || payloadLen < 0 || payloadLen > Int.MAX_VALUE) break // 10MB safety limit

                val maskKey = ByteArray(4)
                if (isMasked) {
                    var readMask = 0
                    while (readMask < 4) {
                        val count = inStream.read(maskKey, readMask, 4 - readMask)
                        if (count <= 0) break
                        readMask += count
                    }
                    if (readMask < 4) break
                }

                val payload = ByteArray(payloadLen.toInt())
                var totalRead = 0
                while (totalRead < payload.size) {
                    val count = inStream.read(payload, totalRead, payload.size - totalRead)
                    if (count <= 0) break
                    totalRead += count
                }
                if (totalRead < payload.size) break

                if (isMasked) {
                    for (i in payload.indices) {
                        payload[i] = (payload[i].toInt() xor maskKey[i % 4].toInt()).toByte()
                    }
                }

                if (opcode == 0x08) {
                    // Close frame
                    try {
                        synchronized(outStream) {
                            outStream.write(byteArrayOf(0x88.toByte(), 0x00.toByte()))
                            outStream.flush()
                        }
                    } catch (ignored: Exception) {}
                    break
                } else if (opcode == 0x09) {
                    // Ping frame
                    sendWebSocketPong(outStream, payload)
                } else if (opcode == 0x01) {
                    // Text frame
                    val text = String(payload, Charsets.UTF_8)
                    try {
                        val msg = JSONObject(text)
                        val action = msg.optString("action", "")

                        if (action == "PING") {
                            val pong = JSONObject().apply {
                                put("action", "PONG")
                                put("timestamp", System.currentTimeMillis())
                            }.toString()
                            wsClient.sendFrame(pong)
                        } else if (action == "JOIN_ROOM") {
                            val roomId = msg.optString("roomId", "fv-family-room-default")
                            val peerId = msg.optString("peerId", "peer-${System.currentTimeMillis()}")
                            val metadata = msg.optJSONObject("metadata")

                            currentRoomId = roomId
                            currentPeerId = peerId
                            wsClient.roomId = roomId
                            wsClient.peerId = peerId
                            wsClient.metadata = metadata

                            val room = relayRooms.computeIfAbsent(roomId) { ConcurrentHashMap() }
                            room[peerId] = wsClient
                            wsClient.onDisconnect = { room.remove(peerId) }

                            val peersArray = JSONArray()
                            val peersWithMetaArray = JSONArray()
                            for ((id, c) in room) {
                                if (id != peerId) {
                                    peersArray.put(id)
                                    val metaObj = JSONObject().apply {
                                        put("peerId", id)
                                        put("metadata", c.metadata ?: JSONObject())
                                    }
                                    peersWithMetaArray.put(metaObj)
                                }
                            }

                            val joinedResp = JSONObject().apply {
                                put("action", "ROOM_JOINED")
                                put("roomId", roomId)
                                put("peers", peersArray)
                                put("peersWithMeta", peersWithMetaArray)
                            }.toString()
                            wsClient.sendFrame(joinedResp)

                            val notifyPeers = JSONObject().apply {
                                put("action", "PEER_JOINED")
                                put("peerId", peerId)
                                put("metadata", metadata ?: JSONObject())
                            }.toString()
                            for ((id, c) in room) {
                                if (id != peerId) {
                                    c.sendFrame(notifyPeers)
                                }
                            }
                        } else if (action == "PRESENCE_ANNOUNCE") {
                            if (!currentRoomId.isNullOrEmpty() && !currentPeerId.isNullOrEmpty()) {
                                val room = relayRooms[currentRoomId]
                                if (room != null) {
                                    val meta = msg.optJSONObject("metadata") ?: msg
                                    wsClient.metadata = meta
                                    val updateMsg = JSONObject().apply {
                                        put("action", "PRESENCE_UPDATE")
                                        put("peerId", currentPeerId)
                                        put("metadata", meta)
                                    }.toString()
                                    for ((id, c) in room) {
                                        if (id != currentPeerId) {
                                            c.sendFrame(updateMsg)
                                        }
                                    }
                                }
                            }
                        } else if (action == "DIRECT_ENVELOPE") {
                            val targetPeerId = msg.optString("targetPeerId", "")
                            val envelope = msg.optJSONObject("envelope")
                            if (!currentRoomId.isNullOrEmpty() && envelope != null) {
                                val room = relayRooms[currentRoomId]
                                if (room != null && targetPeerId.isNotEmpty()) {
                                    val target = room[targetPeerId]
                                    if (target != null) {
                                        val forwardMsg = JSONObject().apply {
                                            put("action", "ENVELOPE")
                                            put("envelope", envelope)
                                        }.toString()
                                        target.sendFrame(forwardMsg)
                                    }
                                }
                            }
                        } else if (action == "BROADCAST_ENVELOPE") {
                            val envelope = msg.optJSONObject("envelope")
                            if (!currentRoomId.isNullOrEmpty() && envelope != null) {
                                val room = relayRooms[currentRoomId]
                                if (room != null) {
                                    val bcastMsg = JSONObject().apply {
                                        put("action", "ENVELOPE")
                                        put("envelope", envelope)
                                    }.toString()
                                    for ((id, c) in room) {
                                        if (id != currentPeerId) {
                                            c.sendFrame(bcastMsg)
                                        }
                                    }
                                }
                            }
                        } else if (action == "PUBLISH_INVITE") {
                            val nonce = (msg.optString("inviteNonce", "").ifEmpty { msg.optString("nonce", "") })
                                .uppercase(Locale.ROOT).replace(Regex("[^A-Z0-9]"), "")
                            val payload = msg.optJSONObject("payload")
                            if (nonce.isNotEmpty() && payload != null) {
                                val expiresAt = payload.optLong("expiresAt", System.currentTimeMillis() + 15 * 60 * 1000)
                                relayInvites[nonce] = Pair(payload, expiresAt)
                                val pubAck = JSONObject().apply {
                                    put("action", "INVITE_PUBLISHED")
                                    put("nonce", nonce)
                                    put("status", "OK")
                                }.toString()
                                wsClient.sendFrame(pubAck)
                            }
                        } else if (action == "LOOKUP_INVITE") {
                            val nonce = (msg.optString("inviteNonce", "").ifEmpty { msg.optString("nonce", "") })
                                .uppercase(Locale.ROOT).replace(Regex("[^A-Z0-9]"), "")
                            val found = relayInvites[nonce]
                            val now = System.currentTimeMillis()
                            if (found != null && (found.second <= 0 || now < found.second)) {
                                val res = JSONObject().apply {
                                    put("action", "INVITE_RESOLVED")
                                    put("nonce", nonce)
                                    put("payload", found.first)
                                }.toString()
                                wsClient.sendFrame(res)
                            } else {
                                val notFound = JSONObject().apply {
                                    put("action", "INVITE_NOT_FOUND")
                                    put("nonce", nonce)
                                }.toString()
                                wsClient.sendFrame(notFound)
                            }
                        }
                    } catch (e: Exception) {
                        Log.w(TAG, "WebSocket message parse warning:", e)
                    }
                }
            }
        } catch (e: Exception) {
            // Client disconnected
        } finally {
            try { client.close() } catch (ignored: Exception) {}
            if (!currentRoomId.isNullOrEmpty() && !currentPeerId.isNullOrEmpty()) {
                val room = relayRooms[currentRoomId]
                if (room != null) {
                    room.remove(currentPeerId)
                    val leftMsg = JSONObject().apply {
                        put("action", "PEER_LEFT")
                        put("peerId", currentPeerId)
                    }.toString()
                    for ((_, c) in room) {
                        c.sendFrame(leftMsg)
                    }
                    if (room.isEmpty()) {
                        relayRooms.remove(currentRoomId)
                    }
                }
            }
        }
    }

    private fun stopSocketsInternal() {
        isRunning = false
        try {
            serverSocket?.close()
            serverSocket = null
        } catch (ignored: Exception) {}

        try {
            fileServerSocket?.close()
            fileServerSocket = null
        } catch (ignored: Exception) {}

        try {
            udpSocket?.close()
            udpSocket = null
        } catch (ignored: Exception) {}

        for (room in relayRooms.values) {
            for (client in room.values) {
                try { client.socket.close() } catch (ignored: Exception) {}
            }
        }
        relayRooms.clear()
        relayInvites.clear()

        isVoiceStreaming = false
        try { audioRecord?.stop(); audioRecord?.release(); audioRecord = null } catch (ignored: Exception) {}
        try { audioTrack?.stop(); audioTrack?.release(); audioTrack = null } catch (ignored: Exception) {}
        try { voiceRecordSocket?.close(); voiceRecordSocket = null } catch (ignored: Exception) {}
        try { voicePlaySocket?.close(); voicePlaySocket = null } catch (ignored: Exception) {}
        stopVideoStreamInternal()

        releaseNetworkLocks()
    }

    @ReactMethod
    fun startP2P(peerId: String, requestedPort: Int, promise: Promise) {
        if (isRunning) {
            val result = Arguments.createMap().apply {
                putString("localIp", getDeviceIpAddress())
                putInt("tcpPort", localTcpPort)
                putString("peerId", localPeerId)
            }
            promise.resolve(result)
            return
        }

        try {
            localPeerId = peerId
            requestedTcpPort = if (requestedPort > 0) requestedPort else 45679
            startSocketsInternal()

            val result = Arguments.createMap().apply {
                putString("localIp", getDeviceIpAddress())
                putInt("tcpPort", localTcpPort)
                putString("peerId", localPeerId)
            }
            Log.i(TAG, "P2P started on IP: ${getDeviceIpAddress()}:$localTcpPort")
            promise.resolve(result)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start P2P:", e)
            promise.reject("P2P_START_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun setBeaconMetadata(familyId: String, familyName: String, inviteNonce: String, promise: Promise) {
        try {
            activeFamilyId = familyId
            activeFamilyName = familyName
            activeInviteNonce = inviteNonce
            safeExecute {
                try {
                    broadcastBeaconInternal()
                } catch (ignored: Throwable) {}
            }
            promise.resolve(true)
        } catch (t: Throwable) {
            Log.w(TAG, "setBeaconMetadata error:", t)
            promise.resolve(false)
        }
    }

    @ReactMethod
    fun setDeviceMetadata(deviceId: String, userId: String, userName: String, userNickname: String, role: String, promise: Promise) {
        try {
            activeDeviceId = deviceId
            activeUserId = userId
            activeUserName = userName
            activeUserNickname = userNickname
            activeRole = role
            safeExecute {
                try {
                    broadcastBeaconInternal()
                } catch (ignored: Throwable) {}
            }
            promise.resolve(true)
        } catch (t: Throwable) {
            Log.w(TAG, "setDeviceMetadata error:", t)
            promise.resolve(false)
        }
    }

    private fun broadcastBeaconInternal() {
        try {
            val sock = udpSocket ?: return
            val beaconJson = JSONObject().apply {
                put("type", "FV_DISCOVERY_BEACON")
                put("peerId", if (activeDeviceId.isNotEmpty()) activeDeviceId else localPeerId)
                put("tcpPort", localTcpPort)
                val sanitizedModel = Build.MODEL?.takeIf { it.isNotBlank() && it.trim().lowercase() != "null" } ?: "Android Device"
                put("deviceName", sanitizedModel)
                if (activeDeviceId.isNotEmpty()) put("deviceId", activeDeviceId)
                if (activeUserId.isNotEmpty()) put("userId", activeUserId)
                if (activeUserName.isNotEmpty()) put("userName", activeUserName)
                if (activeUserNickname.isNotEmpty()) put("userNickname", activeUserNickname)
                if (activeRole.isNotEmpty()) put("role", activeRole)
                if (activeFamilyId.isNotEmpty()) put("familyId", activeFamilyId)
                if (activeFamilyName.isNotEmpty()) put("familyName", activeFamilyName)
                if (activeInviteNonce.isNotEmpty()) put("inviteNonce", activeInviteNonce)
                put("timestamp", System.currentTimeMillis())
            }.toString()

            val bytes = beaconJson.toByteArray(Charsets.UTF_8)
            val targets = mutableSetOf<String>()
            for (bcast in getSubnetBroadcastAddresses()) {
                val ip = bcast.hostAddress
                if (!ip.isNullOrEmpty()) targets.add(ip)
            }
            targets.add("255.255.255.255")
            // Android Wi-Fi Hotspot host gateway and broadcast addresses
            targets.add("192.168.43.1")
            targets.add("192.168.43.255")
            // Android Wi-Fi Direct / P2P addresses
            targets.add("192.168.49.1")
            targets.add("192.168.49.255")
            // Direct unicast to previously seen active peers
            for (p in knownPeers.values) {
                if (p.ip.isNotEmpty() && p.ip != "127.0.0.1") {
                    targets.add(p.ip)
                }
            }

            for (targetHost in targets) {
                try {
                    val addr = InetAddress.getByName(targetHost)
                    val packet = DatagramPacket(bytes, bytes.size, addr, discoveryUdpPort)
                    sock.send(packet)
                } catch (ignored: Exception) {}
            }
        } catch (ignored: Exception) {}
    }

    @ReactMethod
    fun sendTcpPacket(host: String, port: Int, data: String, promise: Promise) {
        safeExecute {
            var clientSocket: Socket? = null
            try {
                clientSocket = Socket().apply {
                    tcpNoDelay = true
                    sendBufferSize = 65536
                }
                bindSocketToWifiIfAvailable(clientSocket)

                // Ultra-fast target resolution bypassing reverse DNS latency on Android
                val targetAddr = try {
                    val parts = host.split(".")
                    if (parts.size == 4 && parts.all { it.toIntOrNull() in 0..255 }) {
                        val bytes = ByteArray(4) { idx -> parts[idx].toInt().toByte() }
                        InetAddress.getByAddress(bytes)
                    } else {
                        InetAddress.getByName(host)
                    }
                } catch (_: Exception) {
                    InetAddress.getByName(host)
                }

                clientSocket.connect(InetSocketAddress(targetAddr, port), 300)
                clientSocket.soTimeout = 1000

                val writer = OutputStreamWriter(clientSocket.getOutputStream(), Charsets.UTF_8)
                writer.write(data)
                writer.write("\n")
                writer.flush()
                try {
                    clientSocket.shutdownOutput()
                } catch (ignored: Exception) {}

                promise.resolve(true)
            } catch (e: Exception) {
                Log.w(TAG, "Failed to send TCP packet to $host:$port", e)
                promise.resolve(false)
            } finally {
                try { clientSocket?.close() } catch (ignored: Exception) {}
            }
        }
    }

    @ReactMethod
    fun broadcastUdpPacket(data: String, port: Int, promise: Promise) {
        safeExecute {
            val isEphemeral = (udpSocket == null)
            val sock = udpSocket ?: try { DatagramSocket().apply { broadcast = true } } catch (e: Exception) { null }
            if (sock == null) {
                promise.resolve(false)
                return@safeExecute
            }
            try {
                bindDatagramSocketToWifiIfAvailable(sock)
                val bytes = data.toByteArray(Charsets.UTF_8)
                val targetPort = if (port > 0) port else discoveryUdpPort

                val targets = mutableSetOf<String>()
                for (bcast in getSubnetBroadcastAddresses()) {
                    val ip = bcast.hostAddress
                    if (!ip.isNullOrEmpty()) targets.add(ip)
                }
                targets.add("255.255.255.255")
                targets.add("192.168.43.1")
                targets.add("192.168.43.255")
                targets.add("192.168.49.1")
                targets.add("192.168.49.255")
                for (p in knownPeers.values) {
                    if (p.ip.isNotEmpty() && p.ip != "127.0.0.1") {
                        targets.add(p.ip)
                    }
                }

                for (targetHost in targets) {
                    try {
                        val addr = InetAddress.getByName(targetHost)
                        val packet = DatagramPacket(bytes, bytes.size, addr, targetPort)
                        sock.send(packet)
                    } catch (ignored: Exception) {}
                }
                promise.resolve(true)
            } catch (e: Exception) {
                Log.w(TAG, "Failed to broadcast UDP packet:", e)
                promise.resolve(false)
            } finally {
                if (isEphemeral) {
                    try { sock.close() } catch (ignored: Exception) {}
                }
            }
        }
    }

    // =========================================================================
    // Large-File Binary Streaming Engine (FV.txt Section 42 & 32: Direct Socket to Disk)
    // =========================================================================

    private fun handleIncomingFileStream(client: Socket) {
        try {
            client.tcpNoDelay = true
            client.receiveBufferSize = 131072
            client.soTimeout = 60000
            val inStream = client.getInputStream()
            val headerBytes = java.io.ByteArrayOutputStream()
            var b: Int
            while (true) {
                b = inStream.read()
                if (b == -1 || b == 0x0A) break
                headerBytes.write(b)
            }
            val headerLine = headerBytes.toString("UTF-8").trim()
            if (headerLine.isEmpty()) return
            val header = JSONObject(headerLine)
            val fileId = header.optString("fileId", "file_${System.currentTimeMillis()}")
            val fileName = header.optString("fileName", "vault_stream_${System.currentTimeMillis()}")
            val totalBytes = header.optLong("fileSize", 0L)
            val mimeType = header.optString("mimeType", "application/octet-stream")

            val maxAllowedBytes = 4L * 1024 * 1024 * 1024 // 4 GB safety cap
            if (totalBytes > maxAllowedBytes) {
                Log.w(TAG, "File stream announced size exceeds 4GB safety limit: $totalBytes")
                return
            }

            val mediaDir = File(reactContext.filesDir, "vault_media").apply { mkdirs() }
            val cleanExt = if (fileName.contains(".")) "." + fileName.substringAfterLast(".") else ""
            val destFile = File(mediaDir, "fv_stream_${System.currentTimeMillis()}$cleanExt")

            val digest = MessageDigest.getInstance("SHA-256")
            var bytesReceived: Long = 0
            val buffer = ByteArray(65536)

            destFile.outputStream().use { outStream ->
                var read: Int
                var lastReportEpoch = System.currentTimeMillis()
                while (inStream.read(buffer).also { read = it } != -1) {
                    outStream.write(buffer, 0, read)
                    digest.update(buffer, 0, read)
                    bytesReceived += read

                    if (bytesReceived > maxAllowedBytes || (totalBytes > 0 && bytesReceived > totalBytes + 65536)) {
                        Log.w(TAG, "File stream exceeded safe size limits, terminating")
                        try { destFile.delete() } catch (_: Exception) {}
                        break
                    }

                    val now = System.currentTimeMillis()
                    if (now - lastReportEpoch > 400 || bytesReceived == totalBytes) {
                        lastReportEpoch = now
                        val progressEvent = Arguments.createMap().apply {
                            putString("fileId", fileId)
                            putDouble("bytesTransferred", bytesReceived.toDouble())
                            putDouble("totalBytes", totalBytes.toDouble())
                            putDouble("percent", if (totalBytes > 0) (bytesReceived * 100.0 / totalBytes) else 0.0)
                            putString("direction", "INCOMING")
                        }
                        sendEvent("onFileTransferProgress", progressEvent)
                    }
                }
            }

            val hashHex = digest.digest().joinToString("") { "%02x".format(it) }
            val fileEvent = Arguments.createMap().apply {
                putString("fileId", fileId)
                putString("fileName", fileName)
                putString("uri", "file://" + destFile.absolutePath)
                putDouble("fileSize", destFile.length().toDouble())
                putString("mimeType", mimeType)
                putString("sha256", hashHex)
            }
            sendEvent("onFileReceived", fileEvent)
        } catch (e: Exception) {
            Log.w(TAG, "handleIncomingFileStream error:", e)
        } finally {
            try { client.close() } catch (ignored: Exception) {}
        }
    }

    @ReactMethod
    fun sendFileStream(host: String, port: Int, filePath: String, fileId: String, promise: Promise) {
        safeExecute {
            var socket: Socket? = null
            try {
                val isContentUri = filePath.startsWith("content://")
                val isFileUri = filePath.startsWith("file://")

                // Determine file size and name depending on URI type
                val fileName: String
                val fileSize: Long
                val inputStream: java.io.InputStream

                if (isContentUri) {
                    // content:// URI — use ContentResolver (required for Android file pickers)
                    val uri = android.net.Uri.parse(filePath)
                    val cursor = reactContext.contentResolver.query(uri, null, null, null, null)
                    var resolvedName = "file_$fileId"
                    var resolvedSize = -1L
                    cursor?.use { c ->
                        if (c.moveToFirst()) {
                            val nameIdx = c.getColumnIndex(android.provider.OpenableColumns.DISPLAY_NAME)
                            val sizeIdx = c.getColumnIndex(android.provider.OpenableColumns.SIZE)
                            if (nameIdx >= 0) resolvedName = c.getString(nameIdx) ?: resolvedName
                            if (sizeIdx >= 0) resolvedSize = c.getLong(sizeIdx)
                        }
                    }
                    fileName = resolvedName
                    fileSize = resolvedSize
                    inputStream = reactContext.contentResolver.openInputStream(uri)
                        ?: throw Exception("Cannot open content URI: $filePath")
                } else {
                    // Regular file path (file:// or bare path)
                    val cleanPath = filePath.removePrefix("file://")
                    val file = File(cleanPath)
                    if (!file.exists() || !file.canRead()) {
                        promise.reject("FILE_NOT_FOUND", "File does not exist or cannot be read: $cleanPath")
                        return@safeExecute
                    }
                    fileName = file.name
                    fileSize = file.length()
                    inputStream = java.io.FileInputStream(file)
                }

                val targetPort = if (port > 0) port else fileServerPort
                socket = Socket().apply {
                    tcpNoDelay = true
                    sendBufferSize = 131072
                }
                bindSocketToWifiIfAvailable(socket)
                socket.connect(InetSocketAddress(host, targetPort), 8000)
                socket.soTimeout = 60000

                val outStream = socket.getOutputStream()
                val ext = if (fileName.contains(".")) fileName.substringAfterLast(".").lowercase() else ""
                val detectedMime = if (ext.isNotEmpty()) {
                    android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) ?: "application/octet-stream"
                } else {
                    "application/octet-stream"
                }

                val headerJson = JSONObject().apply {
                    put("fileId", fileId)
                    put("fileName", fileName)
                    put("fileSize", fileSize)
                    put("mimeType", detectedMime)
                }.toString()

                outStream.write((headerJson + "\n").toByteArray(Charsets.UTF_8))
                outStream.flush()

                val buffer = ByteArray(65536)
                var bytesSent: Long = 0
                val totalBytes = fileSize
                var lastReportEpoch = System.currentTimeMillis()

                inputStream.use { fis ->
                    var read: Int
                    while (fis.read(buffer).also { read = it } != -1) {
                        outStream.write(buffer, 0, read)
                        bytesSent += read

                        val now = System.currentTimeMillis()
                        if (now - lastReportEpoch > 400 || (totalBytes > 0 && bytesSent >= totalBytes)) {
                            lastReportEpoch = now
                            val progressEvent = Arguments.createMap().apply {
                                putString("fileId", fileId)
                                putDouble("bytesTransferred", bytesSent.toDouble())
                                putDouble("totalBytes", totalBytes.toDouble())
                                putDouble("percent", if (totalBytes > 0) (bytesSent * 100.0 / totalBytes) else 100.0)
                                putString("direction", "OUTGOING")
                            }
                            sendEvent("onFileTransferProgress", progressEvent)
                        }
                    }
                }
                outStream.flush()
                promise.resolve(true)
            } catch (e: Exception) {
                Log.w(TAG, "sendFileStream error to $host", e)
                promise.reject("TRANSFER_ERROR", e.message ?: "Failed to stream file")
            } finally {
                try { socket?.close() } catch (ignored: Exception) {}
            }
        }
    }

    @ReactMethod(isBlockingSynchronousMethod = true)
    fun getDetailedNetworkType(): String {
        return detectSystemNetworkType()
    }

    @ReactMethod(isBlockingSynchronousMethod = true)
    fun getLocalIpAddress(): String {
        return getDeviceIpAddress()
    }

    @ReactMethod
    fun getLocalIpAddressAsync(promise: Promise) {
        safeExecute {
            try {
                promise.resolve(getDeviceIpAddress())
            } catch (e: Exception) {
                promise.reject("IP_ERROR", e.message ?: "Failed to resolve IP")
            }
        }
    }

    @ReactMethod
    fun getNetworkStatus(promise: Promise) {
        val rawType = detectSystemNetworkType()
        val result = Arguments.createMap().apply {
            putString("localIp", getDeviceIpAddress())
            putInt("tcpPort", localTcpPort)
            putBoolean("isRunning", isRunning)
            putInt("discoveredPeersCount", knownPeers.size)
            putString("networkType", rawType)
        }
        promise.resolve(result)
    }

    @ReactMethod
    fun ensureRelayServerStarted(promise: Promise) {
        try {
            if (!isRunning || serverSocket == null || serverSocket!!.isClosed) {
                startSocketsInternal()
            }
            val result = Arguments.createMap().apply {
                putString("localIp", getDeviceIpAddress())
                putInt("tcpPort", localTcpPort)
                putBoolean("isRunning", isRunning)
            }
            promise.resolve(result)
        } catch (e: Exception) {
            promise.reject("RELAY_START_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun registerPeerManually(peerId: String, ip: String, port: Int, promise: Promise) {
        val now = System.currentTimeMillis()
        knownPeers[peerId] = PeerRecord(
            peerId = peerId,
            deviceId = peerId,
            userId = peerId,
            userName = "Manual Peer",
            userNickname = "Manual",
            role = "MEMBER",
            ip = ip,
            tcpPort = port,
            deviceName = "Manual Peer ($ip)",
            familyId = "",
            familyName = "",
            inviteNonce = "",
            lastSeenEpoch = now
        )
        val peerData = Arguments.createMap().apply {
            putString("peerId", peerId)
            putString("ip", ip)
            putInt("tcpPort", port)
            putString("deviceName", "Manual Peer ($ip)")
            putDouble("lastSeenEpoch", now.toDouble())
        }
        sendEvent("onPeerDiscovered", peerData)
        promise.resolve(true)
    }

    @ReactMethod
    fun stopP2P(promise: Promise) {
        wasRunningBeforePause = false
        stopSocketsInternal()
        knownPeers.clear()
        Log.i(TAG, "P2P stopped")
        promise.resolve(true)
    }

    // =========================================================================
    // Native Hardware Audio & Video Streaming Engine (0-dependency, P2P VoIP)
    // =========================================================================

    // Video frame chunk reassembly buffer
    private class VideoFrameBuffer(val totalChunks: Int) {
        val chunks = ConcurrentHashMap<Int, ByteArray>()
        val createdAt: Long = System.currentTimeMillis()

        fun isComplete(): Boolean = chunks.size >= totalChunks

        fun assemble(): ByteArray {
            var totalSize = 0
            for (i in 0 until totalChunks) {
                totalSize += chunks[i]?.size ?: 0
            }
            val fullBytes = ByteArray(totalSize)
            var destPos = 0
            for (i in 0 until totalChunks) {
                val c = chunks[i]
                if (c != null) {
                    System.arraycopy(c, 0, fullBytes, destPos, c.size)
                    destPos += c.size
                }
            }
            return fullBytes
        }
    }

    private val remoteVideoFrames = ConcurrentHashMap<Int, VideoFrameBuffer>()
    private val nextVideoFrameSeq = java.util.concurrent.atomic.AtomicInteger(0)
    @Volatile
    private var lastRenderedVideoFrameSeq: Int = -1
    @Volatile
    private var currentAudioSessionId: Int = 0
    @Volatile
    private var lastRemoteAudioEpoch: Long = 0L

    @Volatile
    private var isVoiceStreaming = false
    @Volatile
    private var isMicMuted = false
    private var voiceRecordSocket: DatagramSocket? = null
    private var voicePlaySocket: DatagramSocket? = null
    private var audioRecord: AudioRecord? = null
    private var audioTrack: AudioTrack? = null
    private var echoCanceler: AcousticEchoCanceler? = null
    private var noiseSuppressor: NoiseSuppressor? = null
    private var gainControl: AutomaticGainControl? = null
    private val audioJitterQueue = java.util.concurrent.LinkedBlockingQueue<ByteArray>(25)

    @ReactMethod
    fun startVoiceStream(targetIp: String, requestedPort: Int, promise: Promise) {
        if (isVoiceStreaming) {
            promise.resolve(true)
            return
        }

        val port = if (requestedPort > 0) requestedPort else 45682
        isVoiceStreaming = true

        // Configure system audio mode synchronously BEFORE starting audio threads
        val audioManager = reactContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        try {
            audioManager?.mode = AudioManager.MODE_IN_COMMUNICATION
            audioManager?.isSpeakerphoneOn = true
        } catch (e: Exception) {
            Log.w(TAG, "Failed setting AudioManager mode:", e)
        }

        safeExecute {
            try {
                // 1. Audio Recording Thread (Hardware AEC + Noise Suppressor)
                val sampleRate = 16000
                val channelConfigIn = AudioFormat.CHANNEL_IN_MONO
                val audioFormat = AudioFormat.ENCODING_PCM_16BIT
                val minRecordBuf = AudioRecord.getMinBufferSize(sampleRate, channelConfigIn, audioFormat)
                val recordBufSize = Math.max(minRecordBuf, 3200)

                audioRecord = AudioRecord(
                    MediaRecorder.AudioSource.VOICE_COMMUNICATION,
                    sampleRate,
                    channelConfigIn,
                    audioFormat,
                    recordBufSize
                )

                if (audioRecord?.state == AudioRecord.STATE_INITIALIZED) {
                    val sessionId = audioRecord!!.audioSessionId
                    currentAudioSessionId = sessionId

                    // Attach hardware/platform Acoustic Echo Cancellation (AEC)
                    try {
                        if (AcousticEchoCanceler.isAvailable()) {
                            echoCanceler = AcousticEchoCanceler.create(sessionId)?.apply {
                                enabled = true
                            }
                            Log.i(TAG, "AcousticEchoCanceler attached to session $sessionId")
                        } else {
                            Log.w(TAG, "AcousticEchoCanceler is not available on this device")
                        }
                    } catch (e: Throwable) {
                        Log.w(TAG, "Error initializing AcousticEchoCanceler:", e)
                    }

                    // Attach Noise Suppressor (NS)
                    try {
                        if (NoiseSuppressor.isAvailable()) {
                            noiseSuppressor = NoiseSuppressor.create(sessionId)?.apply {
                                enabled = true
                            }
                            Log.i(TAG, "NoiseSuppressor attached to session $sessionId")
                        }
                    } catch (e: Throwable) {
                        Log.w(TAG, "Error initializing NoiseSuppressor:", e)
                    }

                    // Attach Automatic Gain Control (AGC)
                    try {
                        if (AutomaticGainControl.isAvailable()) {
                            gainControl = AutomaticGainControl.create(sessionId)?.apply {
                                enabled = true
                            }
                            Log.i(TAG, "AutomaticGainControl attached to session $sessionId")
                        }
                    } catch (e: Throwable) {
                        Log.w(TAG, "Error initializing AutomaticGainControl:", e)
                    }

                    audioRecord?.startRecording()
                    val localAddr = findLocalAddressForTarget(targetIp)
                    voiceRecordSocket = if (localAddr != null) {
                        try { DatagramSocket(InetSocketAddress(localAddr, 0)) } catch (e: Exception) { DatagramSocket() }
                    } else {
                        DatagramSocket()
                    }
                    try {
                        voiceRecordSocket?.sendBufferSize = 256 * 1024
                    } catch (ignored: Exception) {}
                    voiceRecordSocket?.let { bindDatagramSocketToWifiIfAvailable(it) }
                    val targetAddr = InetAddress.getByName(targetIp)
                    val pcmBuffer = ByteArray(640)

                    safeExecute {
                        while (isVoiceStreaming && audioRecord != null && audioRecord?.recordingState == AudioRecord.RECORDSTATE_RECORDING) {
                            try {
                                val readBytes = audioRecord?.read(pcmBuffer, 0, pcmBuffer.size) ?: 0
                                if (!isMicMuted && readBytes > 0 && voiceRecordSocket != null && !voiceRecordSocket!!.isClosed) {
                                    val datagram = DatagramPacket(pcmBuffer, readBytes, targetAddr, port)
                                    voiceRecordSocket?.send(datagram)
                                }
                            } catch (e: Exception) {
                                if (!isVoiceStreaming) break
                            }
                        }
                    }
                }
            } catch (e: Exception) {
                Log.w(TAG, "AudioRecord setup error:", e)
            }
        }

        safeExecute {
            try {
                // 2. Audio Playback Engine with Asynchronous Jitter Buffer
                val sampleRate = 16000
                val channelConfigOut = AudioFormat.CHANNEL_OUT_MONO
                val audioFormat = AudioFormat.ENCODING_PCM_16BIT
                val minTrackBuf = AudioTrack.getMinBufferSize(sampleRate, channelConfigOut, audioFormat)
                val trackBufSize = Math.max(minTrackBuf, 6400)

                val audioAttributes = AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build()

                val format = AudioFormat.Builder()
                    .setEncoding(audioFormat)
                    .setSampleRate(sampleRate)
                    .setChannelMask(channelConfigOut)
                    .build()

                audioTrack = AudioTrack.Builder()
                    .setAudioAttributes(audioAttributes)
                    .setAudioFormat(format)
                    .setBufferSizeInBytes(trackBufSize)
                    .setTransferMode(AudioTrack.MODE_STREAM)
                    .build()

                if (audioTrack?.state == AudioTrack.STATE_INITIALIZED) {
                    audioJitterQueue.clear()

                    // Playback Thread consumes from jitter queue asynchronously without blocking the socket
                    safeExecute {
                        var prebufferWait = 0
                        while (isVoiceStreaming && audioJitterQueue.size < 3 && prebufferWait < 15) {
                            Thread.sleep(10)
                            prebufferWait++
                        }
                        try {
                            audioTrack?.play()
                        } catch (ignored: Exception) {}

                        while (isVoiceStreaming && audioTrack != null) {
                            try {
                                val pcm = audioJitterQueue.poll(40, java.util.concurrent.TimeUnit.MILLISECONDS)
                                if (pcm != null && pcm.isNotEmpty() && audioTrack != null) {
                                    audioTrack?.write(pcm, 0, pcm.size)
                                } else if (isVoiceStreaming && audioTrack != null) {
                                    // Queue drained: briefly let queue refill to at least 2 frames (40ms) to prevent popping
                                    var refillWait = 0
                                    while (isVoiceStreaming && audioJitterQueue.size < 2 && refillWait < 6) {
                                        Thread.sleep(8)
                                        refillWait++
                                    }
                                }
                            } catch (e: Exception) {
                                if (!isVoiceStreaming) break
                            }
                        }
                    }

                    // Socket Receiver Thread fills jitter buffer smoothly
                    voicePlaySocket = DatagramSocket(null).apply {
                        reuseAddress = true
                        try {
                            receiveBufferSize = 256 * 1024
                        } catch (ignored: Exception) {}
                        bind(InetSocketAddress(port))
                    }
                    voicePlaySocket?.let { bindDatagramSocketToWifiIfAvailable(it) }

                    val incomingPcmBuf = ByteArray(1280)
                    val localIpStr = getDeviceIpAddress()
                    while (isVoiceStreaming && voicePlaySocket != null && !voicePlaySocket!!.isClosed) {
                        try {
                            val inPacket = DatagramPacket(incomingPcmBuf, incomingPcmBuf.size)
                            voicePlaySocket?.receive(inPacket)
                            val senderHost = inPacket.address?.hostAddress
                            // Discard loopback/self packets to prevent instant runaway feedback loops
                            if (senderHost != null && (senderHost == "127.0.0.1" || senderHost == localIpStr)) {
                                continue
                            }
                            if (inPacket.length > 0) {
                                val chunk = ByteArray(inPacket.length)
                                System.arraycopy(inPacket.data, inPacket.offset, chunk, 0, inPacket.length)
                                if (audioJitterQueue.size >= 18) {
                                    audioJitterQueue.poll() // Drop oldest packet to maintain minimum latency
                                }
                                audioJitterQueue.offer(chunk)
                            }
                        } catch (e: Exception) {
                            if (!isVoiceStreaming) break
                        }
                    }
                }
            } catch (e: Exception) {
                Log.w(TAG, "AudioTrack setup error:", e)
            }
        }

        promise.resolve(true)
    }

    @ReactMethod
    fun stopVoiceStream(promise: Promise) {
        isVoiceStreaming = false
        currentAudioSessionId = 0
        audioJitterQueue.clear()
        try {
            echoCanceler?.enabled = false
            echoCanceler?.release()
            echoCanceler = null
        } catch (ignored: Exception) {}

        try {
            noiseSuppressor?.enabled = false
            noiseSuppressor?.release()
            noiseSuppressor = null
        } catch (ignored: Exception) {}

        try {
            gainControl?.enabled = false
            gainControl?.release()
            gainControl = null
        } catch (ignored: Exception) {}

        try {
            audioRecord?.stop()
            audioRecord?.release()
            audioRecord = null
        } catch (ignored: Exception) {}

        try {
            audioTrack?.stop()
            audioTrack?.release()
            audioTrack = null
        } catch (ignored: Exception) {}

        try {
            voiceRecordSocket?.close()
            voiceRecordSocket = null
        } catch (ignored: Exception) {}

        try {
            voicePlaySocket?.close()
            voicePlaySocket = null
        } catch (ignored: Exception) {}

        try {
            val audioManager = reactContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
            audioManager?.mode = AudioManager.MODE_NORMAL
        } catch (ignored: Exception) {}

        promise.resolve(true)
    }

    @ReactMethod
    fun setMicMuted(muted: Boolean, promise: Promise) {
        isMicMuted = muted
        try {
            val audioManager = reactContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
            audioManager?.isMicrophoneMute = muted
        } catch (ignored: Exception) {}
        promise.resolve(true)
    }

    @ReactMethod
    fun setSpeakerphoneOn(on: Boolean, promise: Promise) {
        try {
            val audioManager = reactContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
            if (audioManager != null) {
                audioManager.mode = AudioManager.MODE_IN_COMMUNICATION
                audioManager.isSpeakerphoneOn = on
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    if (on) {
                        val speaker = audioManager.availableCommunicationDevices.firstOrNull {
                            it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER
                        }
                        if (speaker != null) audioManager.setCommunicationDevice(speaker)
                    } else {
                        val earpiece = audioManager.availableCommunicationDevices.firstOrNull {
                            it.type == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE
                        }
                        if (earpiece != null) audioManager.setCommunicationDevice(earpiece)
                        else audioManager.clearCommunicationDevice()
                    }
                }
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.resolve(false)
        }
    }

    // =========================================================================
    // Native Hardware Video Streaming Engine (Camera2, P2P JPEG Over UDP)
    // =========================================================================

    @Volatile
    private var isVideoStreaming = false
    @Volatile
    private var isFrontCamera = true
    private var videoSendSocket: DatagramSocket? = null
    private var videoReceiveSocket: DatagramSocket? = null
    private var cameraDevice: CameraDevice? = null
    private var captureSession: CameraCaptureSession? = null
    private var imageReader: ImageReader? = null
    private var cameraHandlerThread: HandlerThread? = null
    private var cameraHandler: Handler? = null
    private var currentVideoTargetIp: String = ""
    private var currentVideoPort: Int = 45684

    @Synchronized
    private fun stopVideoStreamInternal() {
        isVideoStreaming = false
        remoteVideoFrames.clear()
        nextVideoFrameSeq.set(0)
        lastRenderedVideoFrameSeq = -1
        
        // Snapshot existing instances to close them safely without destroying newly started sessions
        val oldSession = captureSession
        val oldDevice = cameraDevice
        val oldReader = imageReader
        val oldThread = cameraHandlerThread
        val oldSendSock = videoSendSocket
        val oldRecvSock = videoReceiveSocket

        captureSession = null
        cameraDevice = null
        imageReader = null
        cameraHandlerThread = null
        cameraHandler = null
        videoSendSocket = null
        videoReceiveSocket = null

        safeExecute {
            try { oldSession?.stopRepeating(); oldSession?.close() } catch (ignored: Exception) {}
            try { oldDevice?.close() } catch (ignored: Exception) {}
            try { oldReader?.close() } catch (ignored: Exception) {}
            try { oldThread?.quitSafely() } catch (ignored: Exception) {}
            try { oldSendSock?.close() } catch (ignored: Exception) {}
            try { oldRecvSock?.close() } catch (ignored: Exception) {}
        }
    }

    private fun startCameraCapture(useFront: Boolean, targetIp: String, port: Int) {
        if (ContextCompat.checkSelfPermission(reactContext, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            Log.w(TAG, "CAMERA permission not granted, skipping hardware capture")
            return
        }

        try {
            val cameraManager = reactContext.getSystemService(Context.CAMERA_SERVICE) as? CameraManager ?: return
            var selectedCameraId: String? = null

            val targetFacing = if (useFront) CameraCharacteristics.LENS_FACING_FRONT else CameraCharacteristics.LENS_FACING_BACK
            for (id in cameraManager.cameraIdList) {
                val chars = cameraManager.getCameraCharacteristics(id)
                val facing = chars.get(CameraCharacteristics.LENS_FACING)
                if (facing == targetFacing) {
                    selectedCameraId = id
                    break
                }
            }

            if (selectedCameraId == null && cameraManager.cameraIdList.isNotEmpty()) {
                selectedCameraId = cameraManager.cameraIdList[0]
            }

            if (selectedCameraId == null) return

            cameraHandlerThread = HandlerThread("FV_CameraThread").apply { start() }
            cameraHandler = Handler(cameraHandlerThread!!.looper)

            val chars = cameraManager.getCameraCharacteristics(selectedCameraId)
            val configMap = chars.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP)
            val jpegSizes = configMap?.getOutputSizes(ImageFormat.JPEG)
            var chosenWidth = 480
            var chosenHeight = 360
            if (jpegSizes != null && jpegSizes.isNotEmpty()) {
                val ideal = jpegSizes.filter { (it.width in 400..640 && it.height in 300..480) }
                val best = ideal.minByOrNull { Math.abs(it.width * it.height - 480 * 360) }
                    ?: jpegSizes.filter { it.width in 320..640 }.minByOrNull { Math.abs(it.width * it.height - 480 * 360) }
                    ?: jpegSizes[0]
                chosenWidth = best.width
                chosenHeight = best.height
            }

            val fpsRanges = chars.get(CameraCharacteristics.CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES)
            var targetFpsRange: android.util.Range<Int>? = null
            if (fpsRanges != null && fpsRanges.isNotEmpty()) {
                targetFpsRange = fpsRanges.firstOrNull { it.lower in 12..15 && it.upper in 24..30 }
                    ?: fpsRanges.firstOrNull { it.upper in 20..30 }
                    ?: fpsRanges[0]
            }

            imageReader = ImageReader.newInstance(chosenWidth, chosenHeight, ImageFormat.JPEG, 4)
            val localAddr = findLocalAddressForTarget(targetIp)
            videoSendSocket = if (localAddr != null) {
                try { DatagramSocket(InetSocketAddress(localAddr, 0)) } catch (e: Exception) { DatagramSocket() }
            } else {
                DatagramSocket()
            }
            try {
                videoSendSocket?.sendBufferSize = 1024 * 1024
            } catch (ignored: Exception) {}
            videoSendSocket?.let { bindDatagramSocketToWifiIfAvailable(it) }
            val targetAddr = InetAddress.getByName(targetIp)

            val facing = chars.get(CameraCharacteristics.LENS_FACING)
            val isFront = (facing == CameraCharacteristics.LENS_FACING_FRONT)
            val sensorOrientation = chars.get(CameraCharacteristics.SENSOR_ORIENTATION) ?: 90
            val jpegOrientation = if (isFront) {
                (sensorOrientation + 270) % 360
            } else {
                sensorOrientation
            }

            var lastFrameEpoch = 0L
            imageReader?.setOnImageAvailableListener({ reader ->
                val image = reader.acquireLatestImage() ?: return@setOnImageAvailableListener
                try {
                    val now = System.currentTimeMillis()
                    // Target smooth ~20 fps (every 50ms) with zero latency
                    if (now - lastFrameEpoch >= 50) {
                        lastFrameEpoch = now
                        val plane = image.planes[0]
                        val buffer = plane.buffer
                        val bytes = ByteArray(buffer.remaining())
                        buffer.get(bytes)

                        // 1. Dispatch directly to hardware TextureView (zero Base64, zero bridge lag, 0% flicker)
                        if (bytes.isNotEmpty()) {
                            NativeVideoRegistry.dispatchFrame("local", bytes)
                        }

                        // 2. Chunk and send over UDP (zero IP fragmentation)
                        if (bytes.isNotEmpty() && videoSendSocket != null && !videoSendSocket!!.isClosed) {
                            val chunkSize = 1200
                            val totalChunks = ((bytes.size + chunkSize - 1) / chunkSize)
                            if (totalChunks in 1..100) {
                                val frameSeq = nextVideoFrameSeq.getAndIncrement()
                                for (chunkIdx in 0 until totalChunks) {
                                    val offset = chunkIdx * chunkSize
                                    val length = Math.min(chunkSize, bytes.size - offset)
                                    val packetData = ByteArray(10 + length)
                                    packetData[0] = 0x56.toByte() // 'V'
                                    packetData[1] = 0x46.toByte() // 'F'
                                    // frameSeq (4 bytes)
                                    packetData[2] = ((frameSeq ushr 24) and 0xFF).toByte()
                                    packetData[3] = ((frameSeq ushr 16) and 0xFF).toByte()
                                    packetData[4] = ((frameSeq ushr 8) and 0xFF).toByte()
                                    packetData[5] = (frameSeq and 0xFF).toByte()
                                    // chunkIndex (2 bytes)
                                    packetData[6] = ((chunkIdx ushr 8) and 0xFF).toByte()
                                    packetData[7] = (chunkIdx and 0xFF).toByte()
                                    // totalChunks (2 bytes)
                                    packetData[8] = ((totalChunks ushr 8) and 0xFF).toByte()
                                    packetData[9] = (totalChunks and 0xFF).toByte()
                                    // payload
                                    System.arraycopy(bytes, offset, packetData, 10, length)

                                    val packet = DatagramPacket(packetData, packetData.size, targetAddr, port)
                                    videoSendSocket?.send(packet)
                                }
                            }
                        }
                    }
                } catch (e: Exception) {
                    Log.w(TAG, "Video frame send error:", e)
                } finally {
                    image.close()
                }
            }, cameraHandler)

            cameraManager.openCamera(selectedCameraId, object : CameraDevice.StateCallback() {
                override fun onOpened(camera: CameraDevice) {
                    cameraDevice = camera
                    try {
                        val surface = imageReader?.surface ?: return
                        camera.createCaptureSession(listOf(surface), object : CameraCaptureSession.StateCallback() {
                            override fun onConfigured(session: CameraCaptureSession) {
                                captureSession = session
                                try {
                                    val requestBuilder = camera.createCaptureRequest(CameraDevice.TEMPLATE_RECORD).apply {
                                        addTarget(surface)
                                        set(CaptureRequest.CONTROL_MODE, CaptureRequest.CONTROL_MODE_AUTO)
                                        set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_VIDEO)
                                        set(CaptureRequest.CONTROL_AE_MODE, CaptureRequest.CONTROL_AE_MODE_ON)
                                        set(CaptureRequest.CONTROL_AWB_MODE, CaptureRequest.CONTROL_AWB_MODE_AUTO)
                                        set(CaptureRequest.CONTROL_AE_ANTIBANDING_MODE, CaptureRequest.CONTROL_AE_ANTIBANDING_MODE_AUTO)
                                        set(CaptureRequest.NOISE_REDUCTION_MODE, CaptureRequest.NOISE_REDUCTION_MODE_FAST)
                                        set(CaptureRequest.EDGE_MODE, CaptureRequest.EDGE_MODE_FAST)
                                        if (targetFpsRange != null) {
                                            set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE, targetFpsRange)
                                        }
                                        set(CaptureRequest.JPEG_QUALITY, 70.toByte())
                                        set(CaptureRequest.JPEG_ORIENTATION, jpegOrientation)
                                    }
                                    session.setRepeatingRequest(requestBuilder.build(), null, cameraHandler)
                                } catch (e: Exception) {
                                    Log.w(TAG, "RepeatingRequest error:", e)
                                }
                            }

                            override fun onConfigureFailed(session: CameraCaptureSession) {
                                Log.w(TAG, "Camera capture session configuration failed")
                            }
                        }, cameraHandler)
                    } catch (e: Exception) {
                        Log.w(TAG, "createCaptureSession error:", e)
                    }
                }

                override fun onDisconnected(camera: CameraDevice) {
                    camera.close()
                    cameraDevice = null
                }

                override fun onError(camera: CameraDevice, error: Int) {
                    camera.close()
                    cameraDevice = null
                    Log.w(TAG, "Camera open error: $error")
                }
            }, cameraHandler)
        } catch (e: Exception) {
            Log.w(TAG, "startCameraCapture error:", e)
        }
    }

    @ReactMethod
    fun startVideoStream(targetIp: String, requestedPort: Int, useFront: Boolean, promise: Promise) {
        if (isVideoStreaming) {
            promise.resolve(true)
            return
        }

        val port = if (requestedPort > 0) requestedPort else 45684
        currentVideoTargetIp = targetIp
        currentVideoPort = port
        isFrontCamera = useFront
        isVideoStreaming = true

        // 1. Video Receive Thread
        safeExecute {
            try {
                videoReceiveSocket = DatagramSocket(null).apply {
                    reuseAddress = true
                    try {
                        receiveBufferSize = 1024 * 1024
                    } catch (ignored: Exception) {}
                    bind(InetSocketAddress(port))
                }
                videoReceiveSocket?.let { bindDatagramSocketToWifiIfAvailable(it) }
                val buffer = ByteArray(4096)
                while (isVideoStreaming && videoReceiveSocket != null && !videoReceiveSocket!!.isClosed) {
                    try {
                        val packet = DatagramPacket(buffer, buffer.size)
                        videoReceiveSocket?.receive(packet)
                        if (packet.length >= 10 && packet.data[packet.offset] == 0x56.toByte() && packet.data[packet.offset + 1] == 0x46.toByte()) {
                            // Chunked frame packet
                            val pOffset = packet.offset
                            val frameSeq = ((packet.data[pOffset + 2].toInt() and 0xFF) shl 24) or
                                           ((packet.data[pOffset + 3].toInt() and 0xFF) shl 16) or
                                           ((packet.data[pOffset + 4].toInt() and 0xFF) shl 8) or
                                           (packet.data[pOffset + 5].toInt() and 0xFF)
                            val chunkIdx = ((packet.data[pOffset + 6].toInt() and 0xFF) shl 8) or
                                           (packet.data[pOffset + 7].toInt() and 0xFF)
                            val totalChunks = ((packet.data[pOffset + 8].toInt() and 0xFF) shl 8) or
                                              (packet.data[pOffset + 9].toInt() and 0xFF)

                            val payloadLen = packet.length - 10
                            if (payloadLen > 0 && totalChunks in 1..100 && chunkIdx in 0 until totalChunks) {
                                val chunkData = ByteArray(payloadLen)
                                System.arraycopy(packet.data, pOffset + 10, chunkData, 0, payloadLen)

                                val frameBuffer = remoteVideoFrames.computeIfAbsent(frameSeq) {
                                    VideoFrameBuffer(totalChunks)
                                }
                                frameBuffer.chunks[chunkIdx] = chunkData

                                if (frameBuffer.isComplete()) {
                                    remoteVideoFrames.remove(frameSeq)
                                    val fullBytes = frameBuffer.assemble()
                                    if (fullBytes.isNotEmpty()) {
                                        // Monotonic frame dispatch ensures forward rendering without backwards jitter
                                        if (frameSeq > lastRenderedVideoFrameSeq || (lastRenderedVideoFrameSeq - frameSeq > 500)) {
                                            lastRenderedVideoFrameSeq = frameSeq
                                            NativeVideoRegistry.dispatchFrame("remote", fullBytes)
                                        }
                                    }

                                    // Prune old incomplete frames
                                    val now = System.currentTimeMillis()
                                    for ((key, buf) in remoteVideoFrames) {
                                        if ((now - buf.createdAt) > 1000 || ((frameSeq - key) in 1..100)) {
                                            remoteVideoFrames.remove(key)
                                        }
                                    }
                                }
                            }
                        } else if (packet.length > 0) {
                            // Fallback legacy unchunked packet directly dispatched to hardware TextureView
                            val rawData = ByteArray(packet.length)
                            System.arraycopy(packet.data, packet.offset, rawData, 0, packet.length)
                            NativeVideoRegistry.dispatchFrame("remote", rawData)
                        }
                    } catch (e: Exception) {
                        if (!isVideoStreaming) break
                    }
                }
            } catch (e: Exception) {
                Log.w(TAG, "Video receive socket error:", e)
            }
        }

        // 2. Hardware Camera Capture & Sender
        safeExecute {
            startCameraCapture(useFront, targetIp, port)
        }

        promise.resolve(true)
    }

    @ReactMethod
    fun stopVideoStream(promise: Promise) {
        stopVideoStreamInternal()
        promise.resolve(true)
    }

    @ReactMethod
    fun flipCamera(promise: Promise) {
        if (!isVideoStreaming) {
            isFrontCamera = !isFrontCamera
            promise.resolve(isFrontCamera)
            return
        }

        isFrontCamera = !isFrontCamera
        safeExecute {
            try {
                captureSession?.stopRepeating(); captureSession?.close(); captureSession = null
                cameraDevice?.close(); cameraDevice = null
                imageReader?.close(); imageReader = null
                cameraHandlerThread?.quitSafely(); cameraHandlerThread = null; cameraHandler = null
                videoSendSocket?.close(); videoSendSocket = null

                Thread.sleep(100)
                if (isVideoStreaming) {
                    startCameraCapture(isFrontCamera, currentVideoTargetIp, currentVideoPort)
                }
            } catch (ignored: Exception) {}
        }
        promise.resolve(isFrontCamera)
    }

    // LifecycleEventListener implementation
    override fun onHostResume() {
        if (!isRunning && wasRunningBeforePause) {
            wasRunningBeforePause = false
            try {
                startSocketsInternal()
                Log.i(TAG, "P2P restarted on host resume")
            } catch (e: Exception) {
                Log.w(TAG, "Error resuming P2P on host resume:", e)
            }
        }
    }

    override fun onHostPause() {
        // Crucial fix: DO NOT destroy sockets when minimized/paused!
        // Sockets must keep listening in background so messages, ACKs, and calls are received!
        Log.i(TAG, "P2P sockets retained in background on host pause")
    }

    override fun onHostDestroy() {
        wasRunningBeforePause = false
        stopSocketsInternal()
        knownPeers.clear()
        synchronized(this) {
            try {
                executor.shutdownNow()
            } catch (ignored: Throwable) {}
            try {
                executor = Executors.newCachedThreadPool()
            } catch (ignored: Throwable) {}
        }
        Log.i(TAG, "P2P destroyed on host destroy")
    }
}
