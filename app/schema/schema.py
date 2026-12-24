from datetime import datetime

from pydantic import  BaseModel


#User registration Request
class UserRegistration(BaseModel):
    first_name: str
    last_name: str
    email: str
    phone:str
    password:str


#User Login Request
class UserLogin(BaseModel):
    email: str
    password: str


# User login Response
class LoginResponse(BaseModel):
    access_token: str
    token_type: str='bearer'


# User Profile Response

class UserProfileResponse(BaseModel):
    id: int
    first_name: str
    last_name: str
    email: str
    phone: str
    created_at: datetime
    updated_at: datetime