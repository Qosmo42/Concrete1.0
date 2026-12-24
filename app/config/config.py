from datetime import datetime, timezone, timedelta
import bcrypt

import jwt
DATABASE_URL = "postgresql+asyncpg://postgres:walid123@localhost:5432/MyDB"



# Token Encode Decode
algorithm = "HS256"
secret_key = "walid-practice-secret-key-123456"

def encode_access_token(user_id:int, email:str):
    exp = datetime.now(timezone.utc) + timedelta(minutes=30)
    payload = {"user_id": user_id, "exp": exp, "email": email}
    token = jwt.encode(payload, secret_key, algorithm=algorithm)
    return token


def decode_access_token(token:str):
    payload = jwt.decode(token, secret_key, algorithms=[algorithm])
    return payload



# Password Hash, Hash Verify


def hash_password(password:str):
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(password:str, hashed_password:str):
    return bcrypt.checkpw(password.encode("utf-8"), hashed_password.encode("utf-8"))