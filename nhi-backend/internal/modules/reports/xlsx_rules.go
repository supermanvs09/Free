package reports

import (
	"sort"
	"strconv"

	"github.com/xuri/excelize/v2"
)

// ruleCount is one rule, or one severity's rules together, with the
// distinct identities failing it split human / non-human.
type ruleCount struct {
	Severity, Title   string
	Total, Human, NHI int
	Rules             []ruleCount // a severity's rules, most identities first
}

// rulesBySeverity groups the failing rules by severity, worst first. A
// severity row counts each identity once, so it can be less than the sum of
// its rules: one identity can fail several.
func rulesBySeverity(rep *PostureReport) []ruleCount {
	var out []ruleCount
	for _, sev := range append(append([]string{}, Severities...), "") {
		block := ruleCount{Severity: sev, Title: SeverityLabel(sev)}
		seen := map[int]bool{}
		for _, g := range rep.Groups {
			if g.Severity != sev {
				continue
			}
			r := ruleCount{Severity: sev, Title: g.Title}
			mine := map[int]bool{}
			for _, it := range g.Items {
				if mine[it.Identity] {
					continue
				}
				mine[it.Identity] = true
				human := rep.Identities[it.Identity].Human
				tally(&r, human)
				if !seen[it.Identity] {
					seen[it.Identity] = true
					tally(&block, human)
				}
			}
			block.Rules = append(block.Rules, r)
		}
		if len(block.Rules) == 0 {
			continue
		}
		sort.SliceStable(block.Rules, func(i, j int) bool {
			a, b := block.Rules[i], block.Rules[j]
			if a.Total != b.Total {
				return a.Total > b.Total
			}
			return a.Title < b.Title
		})
		out = append(out, block)
	}
	return out
}

func tally(r *ruleCount, human bool) {
	r.Total++
	if human {
		r.Human++
	} else {
		r.NHI++
	}
}

var ruleSheetCols = []xcol{
	{"Rule", 64, kText, "The posture rule (check), under its severity. Severity rows count each identity once; rule rows count the identities failing that rule, so one identity failing several rules is in each."},
	{"Identities affected", 12, kInt, "Distinct identities failing the rule."},
	{"Human", 10, kInt, "Of those, human identities."},
	{"Non-human", 11, kInt, "Of those, non-human identities."},
}

// rulesSheet is the end-user view: every failing rule under its severity,
// with how many identities it affects, human and non-human.
func (x *wb) rulesSheet(sh string) error {
	f := x.f
	if _, err := f.NewSheet(sh); err != nil {
		return err
	}
	head := make([]interface{}, len(ruleSheetCols))
	for i, c := range ruleSheetCols {
		col := colLetter(i + 1)
		_ = f.SetColWidth(sh, col, col, c.width)
		head[i] = c.name
		x.dict = append(x.dict, [4]string{sh, c.name, c.meaning, kindName(c.kind)})
	}
	if err := f.SetSheetRow(sh, "A1", &head); err != nil {
		return err
	}
	last := colLetter(len(ruleSheetCols))
	_ = f.SetCellStyle(sh, "A1", last+"1", x.st["head"])
	_ = f.SetRowHeight(sh, 1, 30)
	r := 2
	put := func(vals []interface{}, style, num int) error {
		cell, _ := excelize.CoordinatesToCellName(1, r)
		if err := f.SetSheetRow(sh, cell, &vals); err != nil {
			return err
		}
		_ = f.SetCellStyle(sh, cell, cell, style)
		_ = f.SetCellStyle(sh, "B"+strconv.Itoa(r), last+strconv.Itoa(r), num)
		r++
		return nil
	}
	blocks := rulesBySeverity(x.rep)
	if len(blocks) == 0 {
		return put([]interface{}{"No failing rules in this report."}, x.st["text"], x.st["int"])
	}
	for _, b := range blocks {
		if err := put([]interface{}{b.Title, b.Total, b.Human, b.NHI}, x.sev[b.Severity], x.sev[b.Severity]); err != nil {
			return err
		}
		for _, rule := range b.Rules {
			if err := put([]interface{}{rule.Title, rule.Total, rule.Human, rule.NHI}, x.st["indent"], x.st["int"]); err != nil {
				return err
			}
		}
	}
	_ = f.SetPanes(sh, &excelize.Panes{Freeze: true, YSplit: 1, TopLeftCell: "A2", ActivePane: "bottomLeft"})
	x.printSetup(sh, true)
	return nil
}
