package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

// Connection details: which address friends should use to reach a Direct (IP + port) server.
// The manager lists this computer's usable addresses so the dashboard can offer them with copy buttons;
// the person picks one if there is more than one, and the choice is remembered.

// Host is one address a friend could try.
type Host struct {
	Addr      string `json:"addr"`
	Kind      string `json:"kind"`  // lan, vpn, name
	Iface     string `json:"iface"` // network interface, empty for names
	Preferred bool   `json:"preferred"`
}

// ConnectionInfo is the JSON form served to the dashboard.
type ConnectionInfo struct {
	Hosts       []Host `json:"hosts"`
	Chosen      string `json:"chosen"`   // the address to show first
	Override    bool   `json:"override"` // set by ADVERTISE_HOST or by the person
	Port        int    `json:"port"`
	Mode        string `json:"mode"`
	HasPassword bool   `json:"hasPassword"`
	Password    string `json:"password,omitempty"`
	Container   bool   `json:"container"`
}

var virtualIfacePrefixes = []string{"docker", "br-", "veth", "cni", "podman", "virbr", "vmnet", "vboxnet", "lo", "tun", "tap", "flannel", "cali", "kube"}

func isVirtualIface(name string) bool {
	n := strings.ToLower(name)
	for _, p := range virtualIfacePrefixes {
		if strings.HasPrefix(n, p) {
			return true
		}
	}
	return false
}

// addrKind classifies an IPv4 address: lan for private ranges, vpn for the shared 100.64/10 range that
// Tailscale and similar use, "" for anything friends could not reach from outside (public, link-local...).
func addrKind(ip net.IP) string {
	ip4 := ip.To4()
	if ip4 == nil || ip4.IsLoopback() || ip4.IsLinkLocalUnicast() || ip4.IsUnspecified() || ip4.IsMulticast() {
		return ""
	}
	if ip4[0] == 100 && ip4[1]&0xC0 == 64 {
		return "vpn"
	}
	if ip4.IsPrivate() {
		return "lan"
	}
	return "public"
}

// detectHosts lists this computer's IPv4 addresses, best first: private LAN addresses on real interfaces,
// then VPN ones. Interfaces that only exist for containers and virtual machines are skipped.
func detectHosts(ifaces func() ([]net.Interface, error), addrs func(*net.Interface) ([]net.Addr, error)) []Host {
	list, err := ifaces()
	if err != nil {
		return nil
	}
	var out []Host
	for i := range list {
		ifc := list[i]
		if ifc.Flags&net.FlagUp == 0 || ifc.Flags&net.FlagLoopback != 0 || isVirtualIface(ifc.Name) {
			continue
		}
		as, err := addrs(&ifc)
		if err != nil {
			continue
		}
		for _, a := range as {
			ipn, ok := a.(*net.IPNet)
			if !ok {
				continue
			}
			if k := addrKind(ipn.IP); k == "lan" || k == "vpn" || k == "public" {
				out = append(out, Host{Addr: ipn.IP.String(), Kind: k, Iface: ifc.Name})
			}
		}
	}
	rank := map[string]int{"lan": 0, "vpn": 1, "public": 2}
	sort.SliceStable(out, func(i, j int) bool { return rank[out[i].Kind] < rank[out[j].Kind] })
	return out
}

func systemHostname() string {
	h, err := os.Hostname()
	if err != nil {
		return ""
	}
	return strings.TrimSuffix(strings.ToLower(h), ".local")
}

// connectionStore remembers the address the person picked.
type connectionStore struct {
	mu   sync.Mutex
	path string
}

func (s *connectionStore) get() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	b, err := os.ReadFile(s.path)
	if err != nil {
		return ""
	}
	var v struct {
		Host string `json:"host"`
	}
	if json.Unmarshal(b, &v) != nil {
		return ""
	}
	return v.Host
}

func (s *connectionStore) set(host string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if host == "" {
		if err := os.Remove(s.path); err != nil && !errors.Is(err, os.ErrNotExist) {
			return err
		}
		return nil
	}
	b, _ := json.Marshal(map[string]string{"host": host})
	return os.WriteFile(s.path, b, 0o644)
}

// validHostText accepts an IPv4 address or a plain host name, nothing else (no ports, paths or spaces).
func validHostText(h string) bool {
	if h == "" || len(h) > 253 {
		return false
	}
	if net.ParseIP(h) != nil {
		return net.ParseIP(h).To4() != nil
	}
	for _, r := range h {
		if !(r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || r == '-' || r == '.') {
			return false
		}
	}
	return !strings.HasPrefix(h, ".") && !strings.HasPrefix(h, "-")
}

// buildConnection assembles what the dashboard shows. override is ADVERTISE_HOST or the saved choice.
func buildConnection(hosts []Host, hostname, override string, port int, mode, password string, container bool) ConnectionInfo {
	info := ConnectionInfo{Port: port, Mode: mode, HasPassword: password != "", Password: password, Container: container}
	if hostname != "" {
		hosts = append(hosts, Host{Addr: hostname + ".local", Kind: "name"})
	}
	if override != "" {
		found := false
		for _, h := range hosts {
			if h.Addr == override {
				found = true
			}
		}
		if !found {
			hosts = append([]Host{{Addr: override, Kind: kindOfText(override)}}, hosts...)
		}
		info.Chosen, info.Override = override, true
	} else {
		for _, h := range hosts {
			if h.Kind == "lan" {
				info.Chosen = h.Addr
				break
			}
		}
		if info.Chosen == "" && len(hosts) > 0 {
			info.Chosen = hosts[0].Addr
		}
	}
	for i := range hosts {
		hosts[i].Preferred = hosts[i].Addr == info.Chosen
	}
	info.Hosts = hosts
	return info
}

func kindOfText(h string) string {
	if ip := net.ParseIP(h); ip != nil {
		if k := addrKind(ip); k != "" {
			return k
		}
	}
	return "name"
}

// ---- reachability test -------------------------------------------------------------------------

// TestResult says what happened when the manager tried the address itself.
type TestResult struct {
	Resolved []string `json:"resolved"`
	Answered bool     `json:"answered"`
	Detail   string   `json:"detail"`
}

// localOnly reports whether every address is one the manager may probe: this computer or a private
// network. The test sends a small fixed UDP packet, so it must never be pointed at the internet.
func localOnly(ips []net.IP) bool {
	if len(ips) == 0 {
		return false
	}
	for _, ip := range ips {
		if ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() {
			continue
		}
		if ip4 := ip.To4(); ip4 != nil && ip4[0] == 100 && ip4[1]&0xC0 == 64 {
			continue
		}
		return false
	}
	return true
}

var a2sInfo = append([]byte{0xFF, 0xFF, 0xFF, 0xFF, 'T'}, []byte("Source Engine Query\x00")...)

// probeA2S sends a Steam server query and reports whether anything answered (including a challenge).
func probeA2S(ctx context.Context, addr string) (bool, error) {
	var d net.Dialer
	conn, err := d.DialContext(ctx, "udp4", addr)
	if err != nil {
		return false, err
	}
	defer conn.Close()
	deadline := time.Now().Add(2 * time.Second)
	_ = conn.SetDeadline(deadline)
	if _, err := conn.Write(a2sInfo); err != nil {
		return false, err
	}
	buf := make([]byte, 1400)
	n, err := conn.Read(buf)
	if err != nil {
		return false, nil // silence is a normal answer for a game that ignores queries
	}
	if n >= 9 && buf[4] == 0x41 { // challenge: repeat the request with it
		_, _ = conn.Write(append(append([]byte{}, a2sInfo...), buf[5:9]...))
		_ = conn.SetDeadline(deadline.Add(time.Second))
		if n, err = conn.Read(buf); err != nil {
			return true, nil
		}
	}
	return n >= 5 && buf[0] == 0xFF && buf[1] == 0xFF, nil
}

func testConnection(ctx context.Context, host string, queryPort int) (TestResult, error) {
	var res TestResult
	if !validHostText(host) {
		return res, errors.New("not a valid address")
	}
	var ips []net.IP
	if ip := net.ParseIP(host); ip != nil {
		ips = []net.IP{ip}
	} else {
		rctx, cancel := context.WithTimeout(ctx, 3*time.Second)
		defer cancel()
		addrs, err := net.DefaultResolver.LookupIPAddr(rctx, host)
		if err != nil {
			res.Detail = "name_not_found"
			return res, nil
		}
		for _, a := range addrs {
			ips = append(ips, a.IP)
		}
	}
	for _, ip := range ips {
		res.Resolved = append(res.Resolved, ip.String())
	}
	if !localOnly(ips) {
		return res, errors.New("only addresses on this computer or your local network can be tested")
	}
	var v4 net.IP
	for _, ip := range ips {
		if ip.To4() != nil {
			v4 = ip
			break
		}
	}
	if v4 == nil {
		res.Detail = "no_ipv4" // names that only give an IPv6 address: friends may not be able to use them
		return res, nil
	}
	ok, err := probeA2S(ctx, net.JoinHostPort(v4.String(), fmt.Sprint(queryPort)))
	if err != nil {
		res.Detail = "probe_failed"
		return res, nil
	}
	res.Answered = ok
	if ok {
		res.Detail = "answered"
	} else {
		res.Detail = "silent"
	}
	return res, nil
}

// ---- handlers ----------------------------------------------------------------------------------

func connectionHandlers(mux *http.ServeMux, dataDir string, resolve func(http.ResponseWriter, *http.Request) *InstanceRuntime) {
	store := &connectionStore{path: filepath.Join(dataDir, "connection.json")}
	override := func() string {
		if v := strings.TrimSpace(os.Getenv("ADVERTISE_HOST")); validHostText(v) {
			return v
		}
		return store.get()
	}
	mux.HandleFunc("/api/connection", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			rt := resolve(w, r)
			if rt == nil {
				return
			}
			cfg := rt.ConfigMgr.Get()
			hosts := detectHosts(net.Interfaces, (*net.Interface).Addrs)
			writeJSON(w, buildConnection(hosts, systemHostname(), override(), rt.Instance.Port, cfg.NetworkMode, rt.Instance.Password, inContainer()))
		case http.MethodPost:
			var body struct {
				Host string `json:"host"`
			}
			if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body); err != nil {
				http.Error(w, "bad request", http.StatusBadRequest)
				return
			}
			body.Host = strings.TrimSpace(body.Host)
			if body.Host != "" && !validHostText(body.Host) {
				http.Error(w, "not a valid address", http.StatusBadRequest)
				return
			}
			if err := store.set(body.Host); err != nil {
				http.Error(w, err.Error(), http.StatusInternalServerError)
				return
			}
			writeJSON(w, map[string]string{"host": body.Host})
		default:
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
	})
	mux.HandleFunc("/api/connection/test", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		rt := resolve(w, r)
		if rt == nil {
			return
		}
		var body struct {
			Host string `json:"host"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body); err != nil {
			http.Error(w, "bad request", http.StatusBadRequest)
			return
		}
		res, err := testConnection(r.Context(), strings.TrimSpace(body.Host), rt.Instance.Port+1)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		writeJSON(w, res)
	})
}
