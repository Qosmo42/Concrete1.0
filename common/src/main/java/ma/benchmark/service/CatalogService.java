package ma.benchmark.service;
import java.net.URI;
import java.math.BigDecimal;
import ma.benchmark.domain.*;
import ma.benchmark.repo.*;
import org.springframework.data.domain.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import static ma.benchmark.service.ApiTypes.*;

@Service
@Transactional(readOnly=true)
public class CatalogService {
 private final CategoryRepository cats; private final ItemRepository items;
 public CatalogService(CategoryRepository cats,ItemRepository items){this.cats=cats;this.items=items;}
 public static PageRequest page(int page,int size,String sort){
  if(page<0 || size<1 || size>1000)throw new Failure(400,"page >= 0, size 1..1000");
  String[] s=(sort==null||sort.isBlank()?"id,asc":sort).split(",");
  if(!java.util.Set.of("id","name","updatedAt","code","sku","price","stock").contains(s[0]))throw new Failure(400,"Tri invalide");
  try{return PageRequest.of(page,size,Sort.by(s.length>1?Sort.Direction.fromString(s[1]):Sort.Direction.ASC,s[0]));}
  catch(IllegalArgumentException ex){throw new Failure(400,"Tri invalide");}
 }
 private Category cat(long id){return cats.findById(id).orElseThrow(()->new Failure(404,"Catégorie introuvable"));}
 private Item item(long id){return items.findById(id).orElseThrow(()->new Failure(404,"Produit introuvable"));}
 private CategoryView view(Category c){return new CategoryView(c.getId(),c.getCode(),c.getName(),c.getDescription(),c.getUpdatedAt());}
 private ItemView view(Item i){return new ItemView(i.getId(),i.getSku(),i.getName(),i.getPrice(),i.getStock(),i.getDescription(),i.getCategory().getId(),i.getUpdatedAt());}
 public PageView<CategoryView> categories(Pageable p){return PageView.from(cats.findAll(p).map(this::view));}
 public CategoryView category(long id){return view(cat(id));}
 public PageView<ItemView> items(Long categoryId,Pageable p){
  return PageView.from((categoryId==null?items.findAll(p):items.findByCategoryId(categoryId,p)).map(this::view));
 }
 public PageView<ItemView> categoryItems(long id,Pageable p){cat(id);return items(id,p);}
 public ItemView getItem(long id){return view(item(id));}
 private static String required(String val,int limit,String label){if(val==null||val.isBlank()||val.length()>limit)throw new Failure(400,label+" invalide");return val;}
 private static String description(String val){if(val==null)return "";if(val.length()>6000)throw new Failure(400,"description trop longue");return val;}
 private static long categoryId(String uri){
  try {String path=URI.create(uri).getPath(); if(path==null || !path.matches(".*/categories/[0-9]+/?"))throw new IllegalArgumentException();
  String trimmed=path.replaceAll("/$","");return Long.parseLong(trimmed.substring(trimmed.lastIndexOf('/')+1));}
  catch(Exception ex){throw new Failure(400,"category doit être une URI /categories/{id}");}
 }
 private void assign(Category c,CategoryInput in){
  if(in==null)throw new Failure(400,"Corps requis");
  c.setCode(required(in.code(),32,"code")); c.setName(required(in.name(),128,"name")); c.setDescription(description(in.description()));
 }
 private void assign(Item i,ItemInput in){
  if(in==null)throw new Failure(400,"Corps requis");
  i.setSku(required(in.sku(),64,"sku")); i.setName(required(in.name(),128,"name"));
  if(in.price()==null||in.price().signum()<0||in.price().compareTo(new BigDecimal("99999999.99"))>0||in.stock()==null||in.stock()<0)throw new Failure(400,"price/stock invalides");
  i.setPrice(in.price());i.setStock(in.stock());i.setDescription(description(in.description()));i.setCategory(cat(categoryId(in.category())));
 }
 @Transactional public CategoryView create(CategoryInput in){Category c=new Category();assign(c,in);return view(cats.saveAndFlush(c));}
 @Transactional public CategoryView update(long id,CategoryInput in){Category c=cat(id);assign(c,in);return view(cats.saveAndFlush(c));}
 @Transactional public void deleteCategory(long id){Category c=cat(id);if(items.existsByCategoryId(id))throw new Failure(409,"Catégorie non vide");cats.delete(c);cats.flush();}
 @Transactional public ItemView create(ItemInput in){Item i=new Item();assign(i,in);return view(items.saveAndFlush(i));}
 @Transactional public ItemView update(long id,ItemInput in){Item i=item(id);assign(i,in);return view(items.saveAndFlush(i));}
 @Transactional public void deleteItem(long id){items.delete(item(id));items.flush();}
}
