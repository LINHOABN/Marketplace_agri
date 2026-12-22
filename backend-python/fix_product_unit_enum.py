import os
import psycopg2
from dotenv import load_dotenv

load_dotenv()
db_url = os.getenv("DATABASE_URL")

def update_enum():
    if not db_url:
        print("DATABASE_URL non trouvée.")
        return
    
    try:
        conn = psycopg2.connect(db_url)
        conn.autocommit = True
        cur = conn.cursor()
        
        print("Mise à jour de l'ENUM product_unit...")
        
        new_units = ['tonnes', 'seau', 'unit']
        
        for unit in new_units:
            try:
                cur.execute(f"ALTER TYPE product_unit ADD VALUE '{unit}';")
                print(f"Ajouté : {unit}")
            except Exception as e:
                if "already exists" in str(e):
                    print(f"Déjà présent : {unit}")
                else:
                    print(f"Erreur pour {unit}: {e}")
        
        cur.close()
        conn.close()
        print("Terminé.")
    except Exception as e:
        print(f"Erreur de connexion : {e}")

if __name__ == "__main__":
    update_enum()
