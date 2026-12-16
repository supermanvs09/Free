package eventstore

import (
	"fmt"
	"net/url"
	"strings"
	"testing"
)

func TestKeyChunksStayUnderFieldLimitAndKeepEveryKey(t *testing.T) {
	var keys []string
	for i := range 5000 {
		keys = append(keys, fmt.Sprintf("arn:aws:iam::123456789012:role/service-role/some-long-role-name-%d", i))
	}
	chunks := keyChunks(keys)
	var got []string
	for _, c := range chunks {
		// The array as the HTTP parameter carries it: ['k1','k2',...], URL-encoded.
		param := url.QueryEscape("['" + strings.Join(c, "','") + "']")
		if len(param) >= 128<<10 {
			t.Fatalf("chunk of %d keys encodes to %d bytes", len(c), len(param))
		}
		got = append(got, c...)
	}
	if len(chunks) > 5 || strings.Join(got, "|") != strings.Join(keys, "|") {
		t.Fatalf("%d chunks, %d of %d keys back in order", len(chunks), len(got), len(keys))
	}
	if keyChunks(nil) != nil {
		t.Fatal("no keys should mean no chunks")
	}
}
