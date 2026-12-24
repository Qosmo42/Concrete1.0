import os
import os as _os
ROOT = _os.path.dirname(_os.path.dirname(_os.path.abspath(__file__)))
import importlib.machinery, importlib.util, json, sys, datetime as dt
loader = importlib.machinery.SourceFileLoader("scrub", os.path.join(ROOT, "overlay/usr/local/bin/scrub"))
spec = importlib.util.spec_from_loader("scrub", loader); m = importlib.util.module_from_spec(spec); loader.exec_module(m)
m.LOCAL_REPORT_DIR = "/tmp/scrub-test"
tz = m.get_tz("Europe/Stockholm")
disk = {"path":"/dev/sdb","name":"sdb","size":500107862016,"model":"Samsung SSD 860 EVO 500GB","serial":"S3Z2NB0K123456A","tran":"sata","rota":False,
        "partitions":[{"name":"sdb1","size":524288000,"fstype":"vfat","label":"EFI","parttype":"EFI System"},{"name":"sdb2","size":499000000000,"fstype":"ntfs","label":"Windows","parttype":"Microsoft basic data"}]}
j = m.Job(disk, tz)
j.t_start = m.now_utc() - dt.timedelta(minutes=3); j.t_end = m.now_utc()
attrs = [(5,"Reallocated_Sector_Ct",100,100,10,"0x0033",0),(9,"Power_On_Hours",94,94,0,"0x0032",28123),(12,"Power_Cycle_Count",96,96,0,"0x0032",3011),
         (177,"Wear_Leveling_Count",95,95,0,"0x0013",57),(179,"Used_Rsvd_Blk_Cnt_Tot",100,100,10,"0x0013",0),(187,"Reported_Uncorrect",100,100,0,"0x0032",0),
         (194,"Temperature_Celsius",66,41,0,"0x0022",34),(197,"Current_Pending_Sector",100,100,0,"0x0012",0),(241,"Total_LBAs_Written",99,99,0,"0x0032",25999999999)]
sj = {"model_name":"Samsung SSD 860 EVO 500GB","serial_number":"S3Z2NB0K123456A","firmware_version":"RVT04B6Q","rotation_rate":0,
      "user_capacity":{"bytes":500107862016},"logical_block_size":512,"physical_block_size":512,"smart_status":{"passed":True},
      "power_on_time":{"hours":28123},"power_cycle_count":3011,"temperature":{"current":34},"model_family":"Samsung based SSDs",
      "form_factor":{"name":"2.5 inches"},"ata_version":{"string":"ACS-4 T13/BSR INCITS 529 revision 5"},
      "wwn":{"naa":5,"oui":9528,"id":4401234567},
      "ata_smart_attributes":{"table":[{"id":i,"name":n,"value":v,"worst":w,"thresh":t,"flags":{"string":f},"raw":{"value":r,"string":str(r)}} for i,n,v,w,t,f,r in attrs]}}
j.smart_before = sj; j.smart_after = dict(sj, power_on_time={"hours":28123}, temperature={"current":31})
j.smart_before_text = "smartctl 7.4 (sample)\n=== START OF INFORMATION SECTION ===\nModel: x\n"*40; j.smart_after_text = "after\n"*10
j.smart_before_overview = m.smart_overview(sj)
j.ata_sec = m.parse_hdparm_security("Security: \n\t\tsupported\n\tnot\tenabled\n\tnot\tlocked\n\tnot\tfrozen\n\t\tsupported: enhanced erase\n")
j.kind="ata"; j.dev="/dev/sdb"
# identity via same code path as gather(): emulate
d = j.disk
j.ident = {"device_node":"/dev/sdb","make":m.infer_make(sj["model_name"], sj["model_family"], 0),"model":sj["model_name"],"model_family":sj["model_family"],
           "serial":sj["serial_number"],"firmware":sj["firmware_version"],"wwn":m.wwn_string(sj["wwn"]),"media_type":"SSD","interface":"SATA",
           "capacity_bytes":500107862016,"capacity_human":m.human_bytes(500107862016),"logical_sector":512,"physical_sector":512,
           "form_factor":"2.5 inches","ata_version":"ACS-4","nvme_version":"","smartctl_device_type":"auto"}
j.plan = [("ata-enhanced","ATA Enhanced Security Erase","PURGE"),("overwrite","Full-device overwrite (zeros) with full read-back verification","CLEAR")]
j.notes = ["Example note."]
j.sigs_before = [{"offset":"0x200","type":"gpt","label":None,"uuid":"abc","id":None}]
j.attempts = [{"method":"ata-enhanced","label":"ATA Enhanced Security Erase","class":"PURGE","started":m.iso(j.t_start),"ok":True,
               "detail":"ATA enhanced erase completed; drive security returned to 'not enabled'","ended":m.iso(j.t_end),
               "verification":"PASS - 0 of 3120 sampled data blocks retained; no partition/filesystem signatures remain"}]
j.verification = {"method":"Statistical: 6144 blocks ...","passed":True,"verdict":"PASS - 0 of 3120 sampled data blocks retained; no partition/filesystem signatures remain",
                  "details":{"sampled_blocks":6144,"blocks_with_data_before":3120,"retained_unchanged":0,"changed":3120,"blank_after":3120,"read_errors_after":0,"signatures_after":[]}}
j.events = [{"time":m.iso(j.t_start),"event":"erase job started on /dev/sdb"},{"time":m.iso(j.t_end),"event":"report written"}]
j.cmdlog = [{"time":m.iso(j.t_start),"cmd":"hdparm --user-master u --security-set-pass scrub /dev/sdb","rc":0,"seconds":0.1,"output":"security_password=\"scrub\""},
            {"time":m.iso(j.t_start),"cmd":"hdparm --user-master u --security-erase-enhanced scrub /dev/sdb","rc":0,"seconds":96.2,"output":"Issuing SECURITY_ERASE command"}]
j.result = m.classify(j, ("ata-enhanced","ATA Enhanced Security Erase","PURGE", j.verification))
j.asset_tag = "ASSET-00123"
session = {"operator":"Anna Svensson","reference":"Disposal batch 2026-12 / ticket 4711","tzname":"Europe/Stockholm","clock_confirmed":True,"host":m.read_dmi()}
m.write_report(j, session)
print(j.paths)
# failure variant and CLEAR variant
j.result = m.classify(j, ("overwrite","Full-device overwrite","CLEAR",{"verdict":"PASS - 100% of 500.1 GB read back as zeros"})); m.write_report(j, session); print(j.paths["pdf"])
j.result = m.classify(j, None); m.write_report(j, session); print(j.paths["pdf"])
print(m.text_report(j.rec, color=False))
