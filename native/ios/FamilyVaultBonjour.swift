import Foundation

/**
 * iOS Bonjour Discovery Adapter
 * Publishes and browses local _familyvault._tcp services with opaque tokens.
 */
@objc(FamilyVaultBonjour)
public class FamilyVaultBonjour: NSObject, NetServiceDelegate, NetServiceBrowserDelegate {

    private var netService: NetService?
    private var browser: NetServiceBrowser?
    private var discoveredServices = [NetService]()

    @objc public func startPublishing(token: String, port: Int32) {
        let name = "fv-\(token)"
        netService = NetService(domain: "local.", type: "_familyvault._tcp.", name: name, port: port)
        netService?.delegate = self
        netService?.publish()
    }

    @objc public func startDiscovery() {
        browser = NetServiceBrowser()
        browser?.delegate = self
        browser?.searchForServices(ofType: "_familyvault._tcp.", inDomain: "local.")
    }

    public func netServiceBrowser(_ browser: NetServiceBrowser, didFind service: NetService, moreComing: Bool) {
        discoveredServices.append(service)
        service.delegate = self
        service.resolve(withTimeout: 5.0)
    }

    public func netServiceDidResolveAddress(_ sender: NetService) {
        // Discovered resolved peer
    }
}
