from pydantic import BaseModel,Field
class RegisterIn(BaseModel): name:str; email:str; password:str=Field(min_length=8); department:str="Official Statistics"
class LoginIn(BaseModel): email:str; password:str
class QuizGenerate(BaseModel): material_id:int; count:int=Field(ge=1,le=30,default=5); difficulty:str="mixed"; competency:str="General"
class QuizSubmit(BaseModel): answers:dict
class AskIn(BaseModel): question:str=Field(min_length=2,max_length=1000); material_id:int|None=None
