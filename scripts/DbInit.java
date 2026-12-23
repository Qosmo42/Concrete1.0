import java.sql.*;
import java.nio.file.*;
/** Initialisation des 3 bases de benchmark isolées. Utiliser uniquement les bases benchmark_a/c/d. */
class DbInit {
 public static void main(String[] args) throws Exception {
  if(args.length!=4 && args.length!=5) throw new IllegalArgumentException("Usage: DbInit.java <jdbc-prefix, ex jdbc:postgresql://localhost:5432/> <user> <password> <db-dir> [a|c|d]");
  String prefix=args[0], user=args[1], pass=args[2];
  Path dir=Path.of(args[3]);
  String[] variants=args.length==5?new String[]{args[4]}:new String[]{"a","c","d"};
  for(String v : variants){
   if(!java.util.Set.of("a","c","d").contains(v))throw new IllegalArgumentException("Variante invalide");
   String db="benchmark_"+v;
   try(Connection c=DriverManager.getConnection(prefix+"postgres",user,pass); Statement s=c.createStatement()){
    try(ResultSet rs=s.executeQuery("SELECT 1 FROM pg_database WHERE datname='"+db+"'")){
     if(!rs.next()) {rs.close();s.executeUpdate("CREATE DATABASE "+db);}
    }
   }
   try(Connection c=DriverManager.getConnection(prefix+db,user,pass); Statement s=c.createStatement()){
    s.execute(Files.readString(dir.resolve("schema.sql")));
    s.execute(Files.readString(dir.resolve("seed.sql")));
    try(ResultSet rs=s.executeQuery("SELECT (SELECT count(*) FROM category), (SELECT count(*) FROM item)")){rs.next();System.out.println(db+": "+rs.getInt(1)+" catégories, "+rs.getInt(2)+" produits");}
   }
  }
 }
}
