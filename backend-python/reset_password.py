import os, sys
from sqlalchemy import create_engine, text
from dotenv import load_dotenv

load_dotenv()

def reset(email, new_password):
    db_url = os.getenv("DATABASE_URL")
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from utils.security import get_password_hash

    hashed = get_password_hash(new_password)
    engine = create_engine(db_url)
    with engine.connect() as conn:
        result = conn.execute(
            text("UPDATE users SET password_hash = :p WHERE email = :e"),
            {"p": hashed, "e": email}
        )
        conn.commit()
        if result.rowcount > 0:
            print(f"SUCCES : {email} -> mot de passe = '{new_password}'")
        else:
            print(f"ERREUR : Email {email} non trouve.")

if __name__ == "__main__":
    reset("negoabbaabed23@gmail.com", "Admin2024!")
    reset("negoabbaabed@gmail.com", "Admin2024!")
