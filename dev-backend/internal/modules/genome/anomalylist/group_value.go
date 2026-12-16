package anomalylist

import (
	"bytes"
	"encoding/json"
	"fmt"
	"math/big"
	"sort"
	"strconv"
	"strings"
)

// Treat JSON object key order and numerically equal JSON numbers as equal.
// Distinguish JSON types and array order; do not conflate strings and numbers.
func canonicalJSON(raw []byte) (string, json.RawMessage, error) {
	if len(bytes.TrimSpace(raw)) == 0 {
		raw = []byte("null")
	}
	var compact bytes.Buffer
	if err := json.Compact(&compact, raw); err != nil {
		return "", nil, err
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.UseNumber()
	var value any
	if err := dec.Decode(&value); err != nil {
		return "", nil, err
	}
	k, err := valueKey(value)
	return k, json.RawMessage(append([]byte(nil), compact.Bytes()...)), err
}
func valueKey(v any) (string, error) {
	switch x := v.(type) {
	case nil:
		return "n", nil
	case bool:
		if x {
			return "b1", nil
		}
		return "b0", nil
	case string:
		return "s" + strconv.Quote(x), nil
	case json.Number:
		q, ok := new(big.Rat).SetString(string(x))
		if !ok {
			return "", fmt.Errorf("invalid observed number")
		}
		return "d" + q.RatString(), nil
	case []any:
		var b strings.Builder
		b.WriteByte('[')
		for _, v := range x {
			k, e := valueKey(v)
			if e != nil {
				return "", e
			}
			b.WriteString(strconv.Itoa(len(k)))
			b.WriteByte(':')
			b.WriteString(k)
		}
		b.WriteByte(']')
		return b.String(), nil
	case map[string]any:
		names := make([]string, 0, len(x))
		for k := range x {
			names = append(names, k)
		}
		sort.Strings(names)
		var b strings.Builder
		b.WriteByte('{')
		for _, name := range names {
			k, e := valueKey(x[name])
			if e != nil {
				return "", e
			}
			b.WriteString(strconv.Quote(name))
			b.WriteString(strconv.Itoa(len(k)))
			b.WriteByte(':')
			b.WriteString(k)
		}
		b.WriteByte('}')
		return b.String(), nil
	default:
		return "", fmt.Errorf("unsupported observed value type %T", v)
	}
}
