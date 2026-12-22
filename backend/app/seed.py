from sqlalchemy import select
from .database import SessionLocal
from .models import User,Competency,UserCompetency
from .security import hash_password
CS=[("Statistical Sampling","Sampling frames, probability sampling and sample design."),("Survey Methodology","Survey design, collection, non-response and estimation."),("Data Quality","Accuracy, completeness, consistency, timeliness and validation."),("Official Statistics","Principles, standards, dissemination and statistical governance."),("Data Visualization","Communicating statistical information with charts and dashboards."),("Data Analysis","Descriptive analysis, statistical reasoning and interpretation.")]
def seed_demo():
    db=SessionLocal()
    try:
        a=db.scalar(select(User).where(User.email=="admin@statlearn.local"))
        if not a: db.add(User(name="System Administrator",email="admin@statlearn.local",password_hash=hash_password("Admin@123"),role="admin"))
        u=db.scalar(select(User).where(User.email=="learner@statlearn.local"))
        if not u: u=User(name="Demo Learner",email="learner@statlearn.local",password_hash=hash_password("Learner@123"));db.add(u);db.flush()
        for n,d in CS:
            c=db.scalar(select(Competency).where(Competency.name==n))
            if not c: c=Competency(name=n,description=d);db.add(c);db.flush()
            if not db.scalar(select(UserCompetency).where(UserCompetency.user_id==u.id,UserCompetency.competency_id==c.id)):
                scores={"Statistical Sampling":42,"Survey Methodology":88,"Data Quality":55,"Official Statistics":76,"Data Visualization":68,"Data Analysis":61}
                db.add(UserCompetency(user_id=u.id,competency_id=c.id,score=scores[n]))
        db.commit()
    finally: db.close()
