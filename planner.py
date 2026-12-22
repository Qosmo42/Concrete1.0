from ortools.sat.python import cp_model as cp

def plan(tasks, wake=420, bed=1380, gap=30):
    if not (0<=wake<bed<=1440 and 0<=gap<=180 and len(tasks)<=40):
        raise ValueError('請檢查起床與就寢時間、緩衝或任務數量')
    model=cp.CpModel()
    slots,variables,score=[],[],[]
    for i,t in enumerate(tasks):
        a,b,d=t['from'],t['to'],t['minutes']
        if not (0<=a<b<=10080 and 1<=d<=1440 and t['priority'] in range(1,6)):
            raise ValueError('起訖、時長或優先級無效')
        options=[]
        for day in range(7):
            lo=max(a,day*1440+wake)
            hi=min(b,day*1440+bed)-d
            if t['fixed']: hi=min(hi,a)
            if hi>=lo: options.append([lo,hi])
        if not options and t['fixed']: raise ValueError(t['name']+' 超出可用時段或跨越休息時間')
        x=model.new_bool_var(f'use{i}')
        if not options: model.add(x==0)
        if t['fixed']: model.add(x==1)
        s=model.new_int_var_from_domain(cp.Domain.from_intervals(options or [[0,0]]),f's{i}')
        slots.append(model.new_optional_fixed_size_interval_var(s,d+gap,x,f'job{i}'))
        variables.append((s,x,options))
        score.append((t['priority']+5*int(t['urgent']))*500000*x-s)
    model.add_no_overlap(slots)
    model.maximize(sum(score))
    solver=cp.CpSolver()
    solver.parameters.max_time_in_seconds=2
    solver.parameters.num_search_workers=1
    status=solver.solve(model)
    if status==cp.INFEASIBLE: raise ValueError('固定行程重疊或交通緩衝不足，請調整時間或取消活動')
    if status not in (cp.OPTIMAL,cp.FEASIBLE): raise ValueError('求解逾時，請減少任務')
    rows,missing=[],[]
    for t,(s,x,opts) in zip(tasks,variables):
        if solver.value(x):
            start=solver.value(s)
            rows.append(dict(t,start=start,end=start+t['minutes']))
        else: missing.append(t['name']+'／'+('與其他行程競爭時段，已考慮權重和緩衝' if opts else '期限內沒有足夠的連續清醒時間'))
    return dict(rows=sorted(rows,key=lambda r:r['start']),missing=missing,optimal=status==cp.OPTIMAL)
