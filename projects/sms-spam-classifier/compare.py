"""Combine results/*.json into one Markdown comparison table (results/RESULTS.md)."""
import json
from pathlib import Path

RESULTS_DIR = Path("results")
COLUMNS = ["accuracy", "precision", "recall", "f1", "false_positives", "latency_ms", "size_mb"]


def build_table(results_dir: Path = RESULTS_DIR) -> str:
    rows = {}
    for path in sorted(results_dir.glob("*.json")):
        rows.update(json.loads(path.read_text()))
    if not rows:
        raise SystemExit("No results yet: run train_classical.py first.")
    lines = ["| model | " + " | ".join(COLUMNS) + " |", "|---" * (len(COLUMNS) + 1) + "|"]
    for name, m in rows.items():
        lines.append(f"| {name} | " + " | ".join(str(m.get(c, "-")) for c in COLUMNS) + " |")
    return "\n".join(lines)


if __name__ == "__main__":
    table = build_table()
    (RESULTS_DIR / "RESULTS.md").write_text(table + "\n")
    print(table)
