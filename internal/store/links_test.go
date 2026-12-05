package store

import "testing"

func strPtr(s string) *string { return &s }

func TestNextMetaState(t *testing.T) {
	tests := []struct {
		name      string
		kind      Kind
		curURL    string
		curTitle  string
		curMeta   MetaState
		patch     Patch
		wantTitle string
		wantMeta  MetaState
	}{
		// Create URL cases
		{
			name:      "create URL with manual title",
			kind:      KindURL,
			curMeta:   MetaPending,
			patch:     Patch{Title: strPtr("My Site"), FetchMeta: true},
			wantTitle: "My Site",
			wantMeta:  MetaManual,
		},
		{
			name:      "create URL with empty title and fetch enabled",
			kind:      KindURL,
			curMeta:   MetaPending,
			patch:     Patch{Title: strPtr(""), FetchMeta: true},
			wantTitle: "",
			wantMeta:  MetaPending,
		},
		{
			name:      "create URL with empty title and fetch disabled",
			kind:      KindURL,
			curMeta:   MetaPending,
			patch:     Patch{Title: strPtr(""), FetchMeta: false},
			wantTitle: "",
			wantMeta:  MetaFailed,
		},
		// Update URL: explicit title
		{
			name:      "update URL sets manual title",
			kind:      KindURL,
			curURL:    "https://a.example",
			curTitle:  "Fetched",
			curMeta:   MetaOK,
			patch:     Patch{Title: strPtr("Custom")},
			wantTitle: "Custom",
			wantMeta:  MetaManual,
		},
		{
			name:      "update URL clears title with fetch enabled queues pending",
			kind:      KindURL,
			curURL:    "https://a.example",
			curTitle:  "Custom",
			curMeta:   MetaManual,
			patch:     Patch{Title: strPtr(""), FetchMeta: true},
			wantTitle: "",
			wantMeta:  MetaPending,
		},
		{
			name:      "update URL clears title with fetch disabled marks failed",
			kind:      KindURL,
			curURL:    "https://a.example",
			curTitle:  "Custom",
			curMeta:   MetaManual,
			patch:     Patch{Title: strPtr(""), FetchMeta: false},
			wantTitle: "",
			wantMeta:  MetaFailed,
		},
		// Update URL: URL changed without title
		{
			name:      "update URL changes destination on auto title with fetch enabled",
			kind:      KindURL,
			curURL:    "https://a.example",
			curTitle:  "Old",
			curMeta:   MetaOK,
			patch:     Patch{URL: strPtr("https://b.example"), FetchMeta: true},
			wantTitle: "",
			wantMeta:  MetaPending,
		},
		{
			name:      "update URL changes destination on auto title with fetch disabled",
			kind:      KindURL,
			curURL:    "https://a.example",
			curTitle:  "Old",
			curMeta:   MetaOK,
			patch:     Patch{URL: strPtr("https://b.example"), FetchMeta: false},
			wantTitle: "",
			wantMeta:  MetaFailed,
		},
		{
			name:      "update URL same destination keeps existing auto title",
			kind:      KindURL,
			curURL:    "https://a.example",
			curTitle:  "Old",
			curMeta:   MetaOK,
			patch:     Patch{URL: strPtr("https://a.example"), FetchMeta: true},
			wantTitle: "Old",
			wantMeta:  MetaOK,
		},
		{
			name:      "update URL changes destination preserves manual title",
			kind:      KindURL,
			curURL:    "https://a.example",
			curTitle:  "Mine",
			curMeta:   MetaManual,
			patch:     Patch{URL: strPtr("https://b.example"), FetchMeta: true},
			wantTitle: "Mine",
			wantMeta:  MetaManual,
		},
		// RefreshMeta
		{
			name:      "refresh meta on failed URL sets pending",
			kind:      KindURL,
			curURL:    "https://a.example",
			curTitle:  "",
			curMeta:   MetaFailed,
			patch:     Patch{RefreshMeta: true},
			wantTitle: "",
			wantMeta:  MetaPending,
		},
		{
			name:      "refresh meta on ok URL clears and sets pending",
			kind:      KindURL,
			curURL:    "https://a.example",
			curTitle:  "Old",
			curMeta:   MetaOK,
			patch:     Patch{RefreshMeta: true},
			wantTitle: "",
			wantMeta:  MetaPending,
		},
		{
			name:      "refresh meta preserves manual title",
			kind:      KindURL,
			curURL:    "https://a.example",
			curTitle:  "Owner Title",
			curMeta:   MetaManual,
			patch:     Patch{RefreshMeta: true},
			wantTitle: "Owner Title",
			wantMeta:  MetaManual,
		},
		// Non-URL kinds (text, file)
		{
			name:      "text link keeps state when title omitted",
			kind:      KindText,
			curTitle:  "Note",
			curMeta:   MetaManual,
			patch:     Patch{RefreshMeta: true, FetchMeta: true},
			wantTitle: "Note",
			wantMeta:  MetaManual,
		},
		{
			name:      "text link clears title without entering pending",
			kind:      KindText,
			curTitle:  "Note",
			curMeta:   MetaManual,
			patch:     Patch{Title: strPtr(""), FetchMeta: true},
			wantTitle: "",
			wantMeta:  MetaManual,
		},
		{
			name:      "file link sets manual title",
			kind:      KindFile,
			curTitle:  "",
			curMeta:   MetaPending,
			patch:     Patch{Title: strPtr("Spec PDF")},
			wantTitle: "Spec PDF",
			wantMeta:  MetaManual,
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			gotTitle, gotMeta := NextMetaState(tc.kind, tc.curURL, tc.curTitle, tc.curMeta, tc.patch)
			if gotTitle != tc.wantTitle || gotMeta != tc.wantMeta {
				t.Fatalf("NextMetaState() = (%q, %d), want (%q, %d)", gotTitle, gotMeta, tc.wantTitle, tc.wantMeta)
			}
		})
	}
}
