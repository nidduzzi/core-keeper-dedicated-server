package main

import (
	"fmt"
	"strings"
)

// parseVDF reads Valve's KeyValues text format (libraryfolders.vdf, loginusers.vdf, appmanifest_*.acf):
//
//	"key" "value"
//	"key" { ... nested ... }
//
// Values are strings or nested map[string]any. Keys are compared case-sensitively as written. Comments
// (// to end of line) are skipped. This is intentionally small: the files are simple and a dependency
// would not be worth its supply-chain cost for this.
func parseVDF(src string) (map[string]any, error) {
	p := &vdfParser{s: src}
	m, err := p.object(true)
	if err != nil {
		return nil, err
	}
	return m, nil
}

type vdfParser struct {
	s string
	i int
}

func (p *vdfParser) skipSpace() {
	for p.i < len(p.s) {
		c := p.s[p.i]
		if c == ' ' || c == '\t' || c == '\r' || c == '\n' || c == 0xEF || c == 0xBB || c == 0xBF {
			p.i++
			continue
		}
		if c == '/' && p.i+1 < len(p.s) && p.s[p.i+1] == '/' {
			for p.i < len(p.s) && p.s[p.i] != '\n' {
				p.i++
			}
			continue
		}
		return
	}
}

func (p *vdfParser) str() (string, error) {
	if p.i >= len(p.s) || p.s[p.i] != '"' {
		return "", fmt.Errorf("vdf: expected a quoted string at offset %d", p.i)
	}
	p.i++
	var b strings.Builder
	for p.i < len(p.s) {
		c := p.s[p.i]
		switch {
		case c == '\\' && p.i+1 < len(p.s):
			p.i++
			switch p.s[p.i] {
			case 'n':
				b.WriteByte('\n')
			case 't':
				b.WriteByte('\t')
			default:
				b.WriteByte(p.s[p.i]) // \\ and \" and anything else: the character itself
			}
			p.i++
		case c == '"':
			p.i++
			return b.String(), nil
		default:
			b.WriteByte(c)
			p.i++
		}
	}
	return "", fmt.Errorf("vdf: unterminated string")
}

func (p *vdfParser) object(top bool) (map[string]any, error) {
	out := map[string]any{}
	for {
		p.skipSpace()
		if p.i >= len(p.s) {
			if top {
				return out, nil
			}
			return nil, fmt.Errorf("vdf: missing closing brace")
		}
		if p.s[p.i] == '}' {
			if top {
				return nil, fmt.Errorf("vdf: unexpected closing brace")
			}
			p.i++
			return out, nil
		}
		key, err := p.str()
		if err != nil {
			return nil, err
		}
		p.skipSpace()
		if p.i < len(p.s) && p.s[p.i] == '{' {
			p.i++
			child, err := p.object(false)
			if err != nil {
				return nil, err
			}
			out[key] = child
			continue
		}
		val, err := p.str()
		if err != nil {
			return nil, err
		}
		out[key] = val
	}
}

// vdfGet walks nested maps by key, returning nil if any step is missing.
func vdfGet(m map[string]any, keys ...string) any {
	var cur any = m
	for _, k := range keys {
		mm, ok := cur.(map[string]any)
		if !ok {
			return nil
		}
		cur = mm[k]
	}
	return cur
}
