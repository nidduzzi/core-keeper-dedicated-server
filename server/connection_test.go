package main

import (
	"context"
	"net"
	"path/filepath"
	"strconv"
	"testing"
)

func TestAddrKind(t *testing.T) {
	for ip, want := range map[string]string{
		"192.168.1.86": "lan", "10.0.0.5": "lan", "172.16.4.1": "lan", "172.32.0.1": "public",
		"100.96.0.4": "vpn", "100.128.0.1": "public", "127.0.0.1": "", "169.254.1.1": "", "8.8.8.8": "public", "::1": "",
	} {
		if got := addrKind(net.ParseIP(ip)); got != want {
			t.Errorf("%s: got %q want %q", ip, got, want)
		}
	}
}

func fakeIface(name string, flags net.Flags, addrs ...string) (net.Interface, []net.Addr) {
	var as []net.Addr
	for _, a := range addrs {
		ip, n, _ := net.ParseCIDR(a)
		n.IP = ip
		as = append(as, n)
	}
	return net.Interface{Name: name, Flags: flags}, as
}

func TestDetectHostsSkipsVirtualAndDownAndRanks(t *testing.T) {
	type f struct {
		i net.Interface
		a []net.Addr
	}
	var fs []f
	add := func(name string, flags net.Flags, addrs ...string) {
		i, a := fakeIface(name, flags, addrs...)
		fs = append(fs, f{i, a})
	}
	add("lo", net.FlagUp|net.FlagLoopback, "127.0.0.1/8")
	add("tailscale0", net.FlagUp, "100.96.0.4/32", "fe80::1/64")
	add("docker0", net.FlagUp, "172.17.0.1/16")
	add("podman1", net.FlagUp, "10.89.0.1/24")
	add("eth1", 0, "192.168.50.2/24") // down
	add("wlp0s20f3", net.FlagUp, "192.168.1.86/24")
	var list []net.Interface
	for _, x := range fs {
		list = append(list, x.i)
	}
	got := detectHosts(func() ([]net.Interface, error) { return list, nil }, func(i *net.Interface) ([]net.Addr, error) {
		for _, x := range fs {
			if x.i.Name == i.Name {
				return x.a, nil
			}
		}
		return nil, nil
	})
	if len(got) != 2 || got[0].Addr != "192.168.1.86" || got[0].Kind != "lan" || got[1].Addr != "100.96.0.4" || got[1].Kind != "vpn" {
		t.Fatalf("unexpected hosts: %+v", got)
	}
}

func TestBuildConnectionChoosesLanAndKeepsOverride(t *testing.T) {
	hosts := []Host{{Addr: "100.96.0.4", Kind: "vpn"}, {Addr: "192.168.1.86", Kind: "lan"}}
	c := buildConnection(append([]Host{}, hosts...), "dev004", "", 27015, "direct", "pw", false)
	if c.Chosen != "192.168.1.86" || c.Override || !c.HasPassword || len(c.Hosts) != 3 || c.Hosts[2].Addr != "dev004.local" || c.Hosts[2].Kind != "name" {
		t.Fatalf("%+v", c)
	}
	c = buildConnection(append([]Host{}, hosts...), "", "10.1.1.1", 27015, "direct", "", false)
	if c.Chosen != "10.1.1.1" || !c.Override || c.Hosts[0].Addr != "10.1.1.1" || !c.Hosts[0].Preferred || c.HasPassword {
		t.Fatalf("%+v", c)
	}
	c = buildConnection(nil, "", "", 27015, "direct", "", true)
	if c.Chosen != "" || len(c.Hosts) != 0 {
		t.Fatalf("no addresses must not invent one: %+v", c)
	}
}

func TestValidHostText(t *testing.T) {
	for _, h := range []string{"192.168.1.86", "dev004.local", "my-pc"} {
		if !validHostText(h) {
			t.Errorf("%q should be valid", h)
		}
	}
	for _, h := range []string{"", "a b", "host:27015", "http://x", "::1", "a/b", "-x", ".x", "x;rm"} {
		if validHostText(h) {
			t.Errorf("%q should be rejected", h)
		}
	}
}

func TestLocalOnly(t *testing.T) {
	ok := func(s ...string) bool {
		var ips []net.IP
		for _, x := range s {
			ips = append(ips, net.ParseIP(x))
		}
		return localOnly(ips)
	}
	if !ok("192.168.1.5") || !ok("127.0.0.1") || !ok("fe80::1") || !ok("100.96.0.4") {
		t.Error("local addresses must be allowed")
	}
	if ok("8.8.8.8") || ok("192.168.1.5", "8.8.8.8") || ok() {
		t.Error("public or empty must be refused")
	}
}

func a2sServer(t *testing.T, challenge bool) int {
	t.Helper()
	pc, err := net.ListenPacket("udp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { pc.Close() })
	go func() {
		buf := make([]byte, 1400)
		for {
			n, addr, err := pc.ReadFrom(buf)
			if err != nil {
				return
			}
			if challenge && n == len(a2sInfo) {
				pc.WriteTo([]byte{0xFF, 0xFF, 0xFF, 0xFF, 0x41, 1, 2, 3, 4}, addr)
				continue
			}
			pc.WriteTo([]byte{0xFF, 0xFF, 0xFF, 0xFF, 'I', 17, 'x', 0}, addr)
		}
	}()
	return pc.LocalAddr().(*net.UDPAddr).Port
}

func TestProbeA2S(t *testing.T) {
	for _, ch := range []bool{false, true} {
		port := a2sServer(t, ch)
		ok, err := probeA2S(context.Background(), net.JoinHostPort("127.0.0.1", strconv.Itoa(port)))
		if err != nil || !ok {
			t.Errorf("challenge=%v: answered=%v err=%v", ch, ok, err)
		}
	}
}

func TestTestConnection(t *testing.T) {
	port := a2sServer(t, false)
	res, err := testConnection(context.Background(), "127.0.0.1", port)
	if err != nil || !res.Answered || res.Detail != "answered" {
		t.Fatalf("%+v %v", res, err)
	}
	// a silent port is reported as silent, not as an error
	pc, _ := net.ListenPacket("udp4", "127.0.0.1:0")
	defer pc.Close()
	res, err = testConnection(context.Background(), "127.0.0.1", pc.LocalAddr().(*net.UDPAddr).Port)
	if err != nil || res.Answered || res.Detail != "silent" {
		t.Fatalf("%+v %v", res, err)
	}
	if _, err := testConnection(context.Background(), "8.8.8.8", 27016); err == nil {
		t.Error("public addresses must be refused")
	}
	if _, err := testConnection(context.Background(), "bad host", 27016); err == nil {
		t.Error("invalid text must be refused")
	}
}

func TestConnectionStore(t *testing.T) {
	s := &connectionStore{path: filepath.Join(t.TempDir(), "connection.json")}
	if s.get() != "" {
		t.Fatal("empty at first")
	}
	if err := s.set("192.168.1.9"); err != nil || s.get() != "192.168.1.9" {
		t.Fatal("not saved")
	}
	if err := s.set(""); err != nil || s.get() != "" {
		t.Fatal("not cleared")
	}
	if err := s.set(""); err != nil {
		t.Fatal("clearing twice must not fail")
	}
}
