import json, pathlib, shutil, socket
root=pathlib.Path.home()/"Knowledge"
tools=root/"Tools";tools.mkdir(parents=True,exist_ok=True)
for name in ["bin","state","private"]:(tools/name).mkdir(exist_ok=True)
source=pathlib.Path(__file__).resolve().parent
for name in ["knowledge.py","publish.mjs"]:shutil.copy2(source/name,tools/name)
config=tools/"config.json"
if not config.exists():config.write_text(json.dumps({"node":shutil.which("node"),"remote":"gdrive:Obsidian/Knowledge","remote_backup":"gdrive:Obsidian/Knowledge-Backups","device":socket.gethostname()},indent=2))
print("Tools restored. Follow RECOVERY.md for rclone configuration and initialization.")

for source_name,dest_name in [("site.example.json","site.json"),("sync-filter.example.txt","sync-filter.txt")]:
    destination=tools/dest_name
    if not destination.exists():shutil.copy2(source/source_name,destination)
