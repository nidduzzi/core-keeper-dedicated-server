package main

import "testing"

const sampleLibraryFolders = `"libraryfolders"
{
	"0"
	{
		"path"		"/home/u/.local/share/Steam"
		"label"		""
		"contentid"		"123"
		"apps"
		{
			"228980"		"123456"
			"1621690"		"987654321"
		}
	}
	"1"
	{
		"path"		"/mnt/games/SteamLibrary"
		"apps"
		{
		}
	}
}`

const sampleLoginUsers = `"users"
{
	"76561198000000001"
	{
		"AccountName"		"old"
		"PersonaName"		"Old \"Main\""
		"MostRecent"		"0"
		"Timestamp"		"1600000000"
	}
	"76561198000000002"
	{
		"AccountName"		"new"
		"MostRecent"		"1"
		"Timestamp"		"1700000000"
	}
}`

func TestParseVDFLibraryFolders(t *testing.T) {
	m, err := parseVDF(sampleLibraryFolders)
	if err != nil {
		t.Fatal(err)
	}
	if got := vdfGet(m, "libraryfolders", "0", "path"); got != "/home/u/.local/share/Steam" {
		t.Errorf("path 0 = %v", got)
	}
	if got := vdfGet(m, "libraryfolders", "1", "path"); got != "/mnt/games/SteamLibrary" {
		t.Errorf("path 1 = %v", got)
	}
	if got := vdfGet(m, "libraryfolders", "0", "apps", "1621690"); got != "987654321" {
		t.Errorf("app size = %v", got)
	}
}

func TestParseVDFLoginUsersWithEscapes(t *testing.T) {
	m, err := parseVDF(sampleLoginUsers)
	if err != nil {
		t.Fatal(err)
	}
	if got := vdfGet(m, "users", "76561198000000001", "PersonaName"); got != `Old "Main"` {
		t.Errorf("escaped quote: %v", got)
	}
	if got := vdfGet(m, "users", "76561198000000002", "MostRecent"); got != "1" {
		t.Errorf("most recent = %v", got)
	}
}

func TestParseVDFWindowsPathsAndComments(t *testing.T) {
	m, err := parseVDF("// comment\n\"libraryfolders\" { \"0\" { \"path\" \"C:\\\\Program Files (x86)\\\\Steam\" } }")
	if err != nil {
		t.Fatal(err)
	}
	if got := vdfGet(m, "libraryfolders", "0", "path"); got != `C:\Program Files (x86)\Steam` {
		t.Errorf("windows path = %v", got)
	}
}

func TestParseVDFRejectsBrokenInput(t *testing.T) {
	for _, bad := range []string{`"a" {`, `"a" "b`, `}`, `a "b"`} {
		if _, err := parseVDF(bad); err == nil {
			t.Errorf("%q should fail", bad)
		}
	}
	if got := vdfGet(map[string]any{}, "x", "y"); got != nil {
		t.Errorf("missing key should be nil, got %v", got)
	}
}
