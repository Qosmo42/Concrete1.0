let homeTab=0
function homeGroups(){
 const p=profileOf(),place=p?.city||(city==='All cities'?'Nellore':city)
 const local=db.jobs.filter(j=>j.city===place&&!j.closed&&!application(j.id))
 const skills=normal(p?.skills||'').split(/[^a-z0-9]+/).filter(x=>x.length>2)
 const score=j=>Number(fits(j))*10+skills.filter(x=>normal(j.title+' '+brief(j)).includes(x)).length
 local.sort((a,b)=>Number(a.sample)-Number(b.sample)||score(b)-score(a)||b.pay-a.pay)
 return [['For you',local],['Fits my week',local.filter(fits)],['Saved',db.jobs.filter(j=>!j.closed&&saved(j))],['Viewed',views()]]
}
function homeJobs(){
 const groups=homeGroups(),rows=groups[homeTab][1]
 const tabs=groups.map(([label,items],i)=>'<button aria-pressed="'+(homeTab===i)+'" onclick="homeTab='+i+';candidateHome()">'+label+' ('+items.length+')</button>').join('')
 const cards=rows.slice(0,3).map(j=>'<button class=homeJob onclick="details('+j.id+')">'+brand(j)+'<small>'+(j.sample?'Practice only':'Live')+'</small><strong>'+esc(j.title)+'</strong><span>'+esc(j.company)+'</span><span>'+esc(j.area)+', '+esc(j.city)+'</span><b>'+money(j.pay)+'/hr</b></button>').join('')
 return '<div class=homeTabs>'+tabs+'</div><div class=homeCards>'+cards+'</div>'+(cards?'':'<p>'+['No more local roles. Try a different city or set an alert.','Check your availability or browse other shifts.','Save jobs to compare them here.','Open a job to see it here.'][homeTab]+'</p>')
}
function allHomeJobs(){
 const [title,rows]=homeGroups()[homeTab]
 pop(title,'<div class=stack>'+jobLinks(rows)+'</div>')
}
function candidateHome(){
 if(!user)return go(0)
 const p=profileOf(),percent=completion(p),place=p?.city||(city==='All cities'?'Nellore':city)
 const name=p?.contact||user.name
 const face=user.photo?'<img alt="" referrerpolicy=no-referrer src="'+esc(user.photo)+'">':esc(name.slice(0,1).toUpperCase())
 const links=[['work','Applications','go(2)'],['save','Saved jobs','go(1)'],['star','Job alerts','alerts()'],['calendar','My availability','go(5)']]
 const interviews=db.apps.filter(a=>!a.practice&&a.status==='Interview')
 main.innerHTML='<div class=homeGrid><aside class="homeBox homeIdentity"><div class=homeFace style="--done:'+percent+'%"><div>'+face+'</div></div><strong>'+esc(name)+'</strong><small>'+esc(place)+' · '+percent+'% complete</small>'+btn('View profile','go(5)','homeCTA')+
 '<div class=homeStats>'+btn('<b>'+db.apps.filter(a=>!a.practice).length+'</b>Applications','go(2)')+btn('<b>'+interviews.length+'</b>Interviews','go(2)')+'</div><div class=homeNav>'+links.map(([icon,label,act])=>btn(ic(icon)+label,act)).join('')+'</div></aside>'+
 '<div class=homeFeed><section class="homeBox homeBanner"><div><small>PART-TIME IN '+esc(place.toUpperCase())+'</small><h2>Find your next shift</h2>'+btn('Browse jobs','browseLocal()','homeCTA')+'</div>'+ic('work')+'</section>'+
 '<section class=homeBox><div class=between><h2>Recommended jobs</h2>'+btn('View all','allHomeJobs()','homeLink')+'</div>'+homeJobs()+'</section>'+
 '<section class=homeBox><div class=between><h2>Interviews</h2>'+btn('Applications','go(2)','homeLink')+'</div>'+(interviews.map(a=>'<p><b>'+esc(a.company)+' · '+esc(a.title)+'</b><br>'+esc(a.meeting)+'</p>').join('')||'<p>Interview invitations will appear here.</p>')+'</section></div>'+
 '<aside class=homeSide><section class=homeBox>'+ic('star')+'<h3>Job alerts</h3><p>'+(db.alert?db.jobs.filter(j=>alertMatches(db.alert,j)).length+' live matches for your saved search.':'Save a search to see matching live openings.')+'</p>'+btn(db.alert?'Manage alert':'Create alert',db.alert?'alerts()':'browseLocal();alerts()','homeCTA')+'</section><section class=homeBox><h3>Stay safe</h3><p>Never pay for an interview. Keep passwords and OTPs private.</p></section>'+btn('For employers','employer()','outline')+(db.isOwner?btn('Admin','go(4)','outline'):'')+'</aside></div>'
}
function browseLocal(){runSearch('',profileOf()?.city||(city==='All cities'?'Nellore':city),true)}
