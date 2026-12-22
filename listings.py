"""Single-session selections from official notices, outside the research split."""
def public_events():
    rows=[
        ('國樂讓您輕鬆聽','2026-12-19','17:00-18:00','大東戶外舞台舉行國樂演出，主辦：高雄市政府文化局。免票。','https://dadongcenter.kcg.gov.tw/home02.aspx?AP=%243000_DATE-115%2F12%2F19%5E%243000_START-1700%5E%243000_END-1800&DATA=40326&EXEC=D&ID=%243000&IDK=2',''),
        ('國際 2T 經典老車嘉年華・週日','2026-12-20','11:30-20:00','愛河河西路段的老車展與市集，選取第二天的開放時段。','https://khh.travel/zh-tw/event/calendardetail/8276/','2026-12-09'),
        ('高流聖誕趴・聖誕市集首日','2026-12-25','16:00-21:00','高雄流行音樂中心聖誕市集，選取首日市集時段，演出預計於20:30結束。','https://khh.travel/zh-tw/event/calendardetail/8188/','')
    ]
    return [dict(event_id=f'LIVE{i}',title=title,date=day,time=hours,source_type='official_summary',
                 source_url=url,retrieved_date='2026-12-18',published_date=published,
                 organizer_scale='unknown',input_text=f'{day} {hours}。{note}')
            for i,(title,day,hours,note,url,published) in enumerate(rows,1)]
