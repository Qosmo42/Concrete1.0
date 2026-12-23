import sys
import os

# Tambahkan path root agar modul 'scraper' dikenali saat run dari folder apapun
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from scraper.rag_chain import chat_with_rag

def main():
    print("="*50)
    print(" NONGKRONGCEK ANYWHERE: RAG TEST TERMINAL ")
    print("="*50)
    print("Ketik 'exit' atau 'quit' untuk keluar.\n")
    
    session_id = "test_terminal_01"
    
    while True:
        try:
            query = input("User: ")
            if query.lower() in ['exit', 'quit']:
                print("Terima kasih telah mencoba NongkrongCek! Sampai jumpa.")
                break
                
            if not query.strip():
                continue
                
            print("Bot sedang berpikir...")
            answer = chat_with_rag(query, session_id=session_id)
            print(f"\nBot:\n{answer}\n")
            print("-" * 50)
            
        except KeyboardInterrupt:
            print("\nKeluar dari program...")
            break
        except Exception as e:
            print(f"\n[Error] Terjadi kesalahan pada RAG: {e}")

if __name__ == "__main__":
    main()
