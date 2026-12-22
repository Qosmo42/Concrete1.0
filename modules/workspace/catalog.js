const services = {
  'intracity-partload-sdd': 'Intracity · Same day',
  'intracity-partload-ndd': 'Intracity · Next day',
  'intracity-fullload': 'Intracity · Full load',
  'intracity-rental': 'Intracity · Rental',
  'intercity-partload': 'Intercity · Part load',
  'intercity-fullload': 'Intercity · Full load',
  'intercity-biddings': 'Intercity · Bidding',
};

const catalog = Object.create(null);
const sales = ['staff', 'manager', 'executive'];
// A trailing ? marks an optional field. The API and form share these definitions.
function define(kind, group, title, fields, stages, access = {}) {
  catalog[kind] = {
    kind, group, title, stages: stages.split('|'), ...access,
    fields: fields.split(',').map(token => {
      const [name, type = 'text'] = token.replace(/\?$/, '').split(':');
      return { name, type, required: !token.endsWith('?') };
    }),
  };
}
const drafts = 'Draft|In review|Approved|Retired';
const decisions = 'Pending|Approved|Declined';
const queue = 'Open|In progress|Resolved|Closed';
const active = 'Draft|Active|Paused|Expired';
const salesTeam = { roles: sales };
const team = { roles: sales, shared: true };
const finance = (kind, title, fields, stages) => define(kind,'Finance',title,fields,stages);
finance('invoices','Invoices','Invoice,Customer,Issue date:date,Due date:date,Amount:money,Order?,Description:note?','Draft|Issued|Paid|Void');
finance('receipts','Payment receipts','Reference,Customer,Invoice?,Date:date,Amount:money,Method,Notes:note?','Pending|Received|Reversed');
finance('expenses','Expenses','Expense,Category,Payee,Date:date,Amount:money,Receipt reference?,Notes:note?','Pending|Approved|Paid|Declined');
finance('payroll','Payroll','Employee,Period:month,Gross:money,Deductions:money,Notes:note?','Draft|Approved|Paid');
finance('tax','Tax and compliance','Obligation,Period:month,Due date:date,Amount:money,Filing reference?,Owner?','Pending|Filed|Paid');
finance('coupons','Discount codes','Code,Discount percent:percent,Minimum spend:money,Expiry:date,Notes:note?',active);
finance('gift','Gift codes','Code,Amount:money,Customer?,Expiry:date','Draft|Issued|Redeemed|Expired');

const hr = (kind,title,fields,stages,access) => define(kind,'People',title,fields,stages,access);
hr('leave','Leave requests','Employee,Leave type,Start:date,End:date,Reason:note',decisions);
hr('attendance','Attendance','Employee,Date:date,Start:time?,End:time?,Notes:note?','Present|Remote|Absent|On leave',salesTeam);
hr('time','Timesheets','Employee,Project,Date:date,Hours:hours,Description:note?',decisions);
hr('reviews','Performance reviews','Employee,Period:month,Goal,Score:percent,Feedback:note','Draft|Reviewed|Closed');
hr('policies','Policies','Policy,Effective date:date,Version,Policy text:note',drafts);
hr('announcements','Announcements','Headline,Date:date,Message:note','Draft|Published|Retired',{...team,readOnly:true});
hr('grievances','Grievances','Subject,Employee,Date:date,Details:note,Resolution:note?',queue);
hr('messages','Team conversation','Message:note','Posted',{...team,appendOnly:true});
hr('onboarding','Recruitment and onboarding','Candidate,Position,Contact,Start:date?,Checklist:note?','Screening|Interview|Offer|Joined|Declined');

const selling = (kind,title,fields,stages,access=salesTeam) => define(kind,'Sales',title,fields,stages,access);
selling('leads','Leads','Company,Contact,Phone,Email:email?,Source?,Value:money?,Next action:date?,Notes:note?','New|Contacted|Qualified|Won|Lost');
selling('crm','Customer relationships','Company,Contact,Interaction:note,Follow up:date,Owner?','Follow up|Active|Dormant');
selling('quotes','Quotations','Quote,Company,Service:service,Amount:money,Valid until:date,Terms:note?','Draft|Presented|Accepted|Declined');
selling('targets','Sales targets','Representative,Period:month,Target:money,Achieved:money,Notes:note?','Open|Reviewed|Closed');
selling('customers','Customer onboarding','Company,Contact,Email:email,Phone,Next action:date?,Checklist:note?', 'New|Verification|Active|Declined');
selling('visits','Daily visits','Company,Location,Date:date,Contact,Outcome:note?,Next action:date?','Scheduled|Visited|Cancelled');
selling('materials','Sales materials','Title,Link:url,Description:note?',drafts,{...team,readOnly:true});
selling('company','Company profile','Name,Email:email,Phone,Address:note,Website:url?',drafts,{...team,readOnly:true});

const marketing = (kind,title,fields,stages=drafts) => define(kind,'Marketing',title,fields,stages);
marketing('campaigns','Campaigns','Campaign,Channel,Start:date,End:date,Budget:money,Spend:money?,Leads:count?,Objective:note',active);
marketing('content','Content library','Title,Channel,Author,Publish date:date?,Content:note');
marketing('social','Social accounts','Network,Handle,Link:url,Owner,Notes:note?',active);
marketing('email','Email drafts','Subject,Audience,Planned date:date?,Body:note','Draft|In review|Approved|Retired');
marketing('seo','Search optimization','Page:url,Keyword,Title,Description:note,Owner?',queue);
marketing('offers','Promotions','Promotion,Code,Start:date,End:date,Offer:note',active);
marketing('referrals','Referrals','Referrer,Contact,Code,Reward:money,Date:date','Pending|Qualified|Rewarded|Declined');
marketing('loyalty','Loyalty rewards','Customer,Reason,Points:count,Date:date','Pending|Earned|Redeemed|Expired');
marketing('segments','Customer segments','Segment,Criteria:note,Owner,Audience size:count?',active);
marketing('surveys','Survey responses','Survey,Respondent,Date:date,Rating:rating,Feedback:note',queue);
marketing('landing','Landing page drafts','Page,Headline,Body:note,Button label,Destination:url',drafts);

define('tickets','Support','Support tickets','Subject,Order?,Category,Description:note,Reply:note?', 'Open|In progress|Escalated|Resolved|Closed',{roles:['customer']});
define('vehicles','Fleet','Vehicles','Registration,Vehicle type,Capacity kg:count,Insurance expiry:date?,Driver?,Notes:note?', 'Available|On duty|Maintenance|Retired',{roles:['vendor']});
define('vendorSettings','Fleet','Dispatch preferences','Contact,Phone,Email:email,Operating area,Instructions:note?', 'Current',{roles:['vendor']});
define('hubZones','Operations','Hub zones','Zone,Hub,Postal codes,Radius km:number,Notes:note?',active);
define('groundZones','Operations','Ground reporting zones','Zone,Hub,Reporting point,Latitude:latitude,Longitude:longitude,Radius km:number',active);
define('rates','Operations','Service rates','Service:service,Base fare:money,Per kg:money,Minimum:money,Notes:note?',active);
module.exports = { catalog, services, sales };
