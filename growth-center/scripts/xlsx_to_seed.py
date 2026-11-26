"""Convert the provided Attendee Dataset.xlsx into JSON seed files (raw rows, duplicates kept).
Usage: python scripts/xlsx_to_seed.py  (run from growth-center/)"""
import json, pathlib, pandas as pd
SRC = pathlib.Path('data/source/Attendee Dataset.xlsx'); OUT = pathlib.Path('data/seed')
SHEETS = {'Event':'event','Targets':'targets','Campaigns':'campaigns','Daily Marketing':'daily_marketing',
          'People':'people','Interest and Engagement':'interactions','Registrations':'registrations',
          'Registration History':'registration_history','Check-ins':'checkins'}
DATE_ONLY = {'activity_date','history_start','history_end'}
def conv(col, v):
    if pd.isna(v): return None
    if isinstance(v, pd.Timestamp):
        return v.strftime('%Y-%m-%d') if col in DATE_ONLY else v.strftime('%Y-%m-%d %H:%M:%S')
    if hasattr(v, 'item'): return v.item()
    return v
x = pd.ExcelFile(SRC)
for sheet, name in SHEETS.items():
    d = x.parse(sheet)
    rows = [{c: conv(c, r[c]) for c in d.columns} for _, r in d.iterrows()]
    (OUT / f'{name}.json').write_text(json.dumps(rows, ensure_ascii=False))
    print(name, len(rows))
