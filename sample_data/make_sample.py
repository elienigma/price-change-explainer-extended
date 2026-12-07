"""Generate a one-product slice of the fictional course exports and Excel files."""
import re
import shutil
import sys
from pathlib import Path

source, company = map(Path, sys.argv[1:3])
out = Path(__file__).resolve().parent
exports = out / "exports"
exports.mkdir(exist_ok=True)
product = "200001"
items, vendors = set(), set()
for file in ["SAP_EXPORT_COSTED_BOM.csv", "SAP_EXPORT_BOM.csv", "SAP_EXPORT_PRICE_CONDITIONS.csv"]:
    lines = (source / file).read_text(encoding="latin1").splitlines()
    selected = []
    for line in lines:
        fields = line.split(";")
        if not fields[0].isdigit():
            if not fields[0].startswith("*"):
                selected.append(line)
            continue
        if "CONDITIONS" in file:
            if fields[2].lstrip("0") not in items:
                continue
            vendors.add(fields[0].lstrip("0"))
        else:
            if fields[0].lstrip("0") != product:
                continue
            items.add(fields[3].lstrip("0"))
        selected.append(line)
    (exports / file).write_text("\n".join(selected), encoding="latin1")
for file, allowed in [("SE16_MARA.txt", items | {product}), ("SE16_LFA1.txt", vendors)]:
    lines = (source / file).read_text(encoding="latin1").splitlines()
    selected = [line for line in lines if not line[:1].isdigit() or line.split("\t")[0].lstrip("0") in allowed]
    selected[1] = f"Number of entries selected:   {len(allowed)}"
    (exports / file).write_text("\n".join(selected), encoding="latin1")
shutil.copy2(source / "SE16_TCURR.txt", exports)
for sub, pattern in [("Old Product Bom", "OldBOM_*.xlsx"), ("price_lists", "PriceList_*.xlsx")]:
    target = out / "company_files" / sub
    target.mkdir(parents=True, exist_ok=True)
    for path in (company / sub).glob(pattern):
        ids = set(re.findall(r"(?<!\d)\d{6}(?!\d)", path.name))
        if ids & ({product} if sub == "Old Product Bom" else items):
            shutil.copy2(path, target)

