package engine

import (
	"regexp"
	"strings"
)

var iamPrincipalARN = regexp.MustCompile(`^arn:aws[a-z-]*:iam::[0-9]*:(role|user)/`)

// normalizeKey gives an IAM role or user the same node key and type whichever
// rule found it, so that paths through it connect. Everything else (account
// roots, services, providers, other prefixes) is returned unchanged.
func normalizeKey(key, entityType string) (string, string) {
	prefix, arn, ok := strings.Cut(key, ":")
	if !ok || (prefix != "identity" && prefix != "principal" && prefix != "role") {
		return key, entityType
	}
	m := iamPrincipalARN.FindStringSubmatch(arn)
	switch {
	case m == nil:
		return key, entityType
	case m[1] == "role":
		return "role:" + arn, "IAMRole"
	default:
		return "identity:" + arn, "AWSIdentity"
	}
}

func normalizeRow(row Row) Row {
	row.SrcKey, row.SrcType = normalizeKey(row.SrcKey, row.SrcType)
	row.TgtKey, row.TgtType = normalizeKey(row.TgtKey, row.TgtType)
	return row
}
