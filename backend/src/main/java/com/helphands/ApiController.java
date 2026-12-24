package com.helphands;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.helphands.Models.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
public class ApiController {
  record Register(@NotBlank String name, @Email @NotBlank String email, @Size(min = 8) @NotNull String password,
      String location, @Pattern(regexp = "volunteer|help-seeker") @NotNull String role) {}
  record Login(@NotBlank String email, @NotBlank String password) {}
  record Note(@Size(max = 1000) String note) {}
  record NewRequest(@NotBlank @Size(max = 200) String title, @NotBlank String category,
      @NotBlank @Size(max = 2000) String description, @NotBlank String location, @NotBlank String urgency) {}
  record Status(@Pattern(regexp = "In Review|Active|Completed|Rejected") @NotNull String status) {}
  record UpdateProfile(@NotBlank @Size(max = 120) String name, @Size(max = 160) String location) {}
  record ApplicationStatus(@Pattern(regexp = "Pending|Confirmed|Completed|Rejected|Withdrawn") @NotNull String status) {}
  record NewContact(@NotBlank @Size(max = 120) String name, @Email @NotBlank String email,
      @NotBlank @Size(max = 160) String subject, @NotBlank @Size(min = 10, max = 2000) String message) {}
  record ChangePassword(@NotBlank String currentPassword, @Size(min = 8) @NotNull String newPassword) {}

  private final Repos.Users users;
  private final Repos.Opportunities opps;
  private final Repos.Applications apps;
  private final Repos.Requests requests;
  private final Repos.Contacts contacts;
  private final BCryptPasswordEncoder enc;
  private final ObjectMapper om;

  ApiController(Repos.Users u, Repos.Opportunities o, Repos.Applications a, Repos.Requests r,
      Repos.Contacts c, BCryptPasswordEncoder e, ObjectMapper m) {
    users = u; opps = o; apps = a; requests = r; contacts = c; enc = e; om = m;
  }

  private static ResponseStatusException fail(HttpStatus s, String m) { return new ResponseStatusException(s, m); }
  private User me(Authentication a) { return users.findById((Long) a.getPrincipal()).orElseThrow(); }
  private Map<String, Object> session(User u) {
    u.token = UUID.randomUUID().toString();
    users.save(u);
    return Map.of("token", u.token, "user", u);
  }

  @PostMapping("/auth/register") Object register(@Valid @RequestBody Register b) {
    String email = b.email().trim().toLowerCase();
    if (users.findByEmail(email).isPresent()) throw fail(HttpStatus.CONFLICT, "Email already registered");
    var u = new User();
    u.name = b.name(); u.email = email; u.location = b.location(); u.role = b.role();
    u.password = enc.encode(b.password());
    return session(u);
  }
  @PostMapping("/auth/login") Object login(@Valid @RequestBody Login b) {
    var u = users.findByEmail(b.email().trim().toLowerCase())
        .filter(x -> enc.matches(b.password(), x.password))
        .orElseThrow(() -> fail(HttpStatus.UNAUTHORIZED, "Wrong email or password"));
    return session(u);
  }
  @PostMapping("/auth/logout") Map<String, String> logout(Authentication a) {
    var u = me(a);
    u.token = null;
    users.save(u);
    return Map.of("message", "Logged out");
  }
  @PostMapping("/auth/change-password") Object changePassword(@Valid @RequestBody ChangePassword b, Authentication a) {
    var u = me(a);
    if (!enc.matches(b.currentPassword(), u.password)) {
      throw fail(HttpStatus.UNAUTHORIZED, "Current password is incorrect");
    }
    u.password = enc.encode(b.newPassword());
    return session(u);
  }
  @GetMapping("/me") User current(Authentication a) { return me(a); }
  @PatchMapping("/me") User updateProfile(@Valid @RequestBody UpdateProfile b, Authentication a) {
    var u = me(a);
    u.name = b.name().trim();
    u.location = b.location() != null ? b.location().trim() : null;
    return users.save(u);
  }

  private static boolean matchesText(String value, String query) {
    if (query == null || query.isBlank()) return true;
    return value != null && value.toLowerCase().contains(query.trim().toLowerCase());
  }

  private static boolean matchesExact(String value, String expected) {
    if (expected == null || expected.isBlank()) return true;
    return value != null && value.equalsIgnoreCase(expected.trim());
  }

  private ObjectNode toOpportunityNode(Opportunity o) throws Exception {
    var n = (ObjectNode) om.readTree(o.json);
    n.put("availableSlots", o.availableSlots);
    return n;
  }

  @GetMapping("/opportunities")
  List<ObjectNode> opportunities(
      @RequestParam(required = false) String category,
      @RequestParam(required = false) String location,
      @RequestParam(required = false) String search) throws Exception {
    var out = new ArrayList<ObjectNode>();
    for (var o : opps.findAll()) {
      var n = toOpportunityNode(o);
      if (!matchesExact(n.path("category").asText(null), category)) continue;
      if (!matchesText(n.path("location").asText(null), location)) continue;
      if (search != null && !search.isBlank()) {
        boolean hit = matchesText(n.path("title").asText(null), search)
            || matchesText(n.path("shortDescription").asText(null), search)
            || matchesText(n.path("category").asText(null), search)
            || matchesText(n.path("location").asText(null), search);
        if (!hit) continue;
      }
      out.add(n);
    }
    return out;
  }
  @GetMapping("/opportunities/categories") List<String> opportunityCategories() throws Exception {
    var categories = new TreeSet<String>();
    for (var o : opps.findAll()) {
      String cat = om.readTree(o.json).path("category").asText("");
      if (!cat.isBlank()) categories.add(cat);
    }
    return new ArrayList<>(categories);
  }
  @GetMapping("/opportunities/{id}") ObjectNode opportunityById(@PathVariable String id) throws Exception {
    var o = opps.findById(id).orElseThrow(() -> fail(HttpStatus.NOT_FOUND, "Opportunity not found"));
    return toOpportunityNode(o);
  }
  @PostMapping("/saved/{id}") Set<String> toggleSave(@PathVariable String id, Authentication a) {
    var u = me(a);
    if (!u.savedIds.remove(id)) u.savedIds.add(id);
    return users.save(u).savedIds;
  }

  @GetMapping("/applications") List<Application> mine(Authentication a) { return apps.findByUserId(me(a).id); }

  @Transactional @PostMapping("/applications/{id}")
  Application apply(@PathVariable String id, @Valid @RequestBody Note b, Authentication a) {
    var u = me(a);
    var o = opps.lock(id).orElseThrow(() -> fail(HttpStatus.NOT_FOUND, "Opportunity not found"));
    if (apps.findByUserIdAndOpportunityId(u.id, id).isPresent()) throw fail(HttpStatus.CONFLICT, "Already applied");
    if (o.availableSlots <= 0) throw fail(HttpStatus.CONFLICT, "This shift is full");
    o.availableSlots--;
    var x = new Application();
    x.userId = u.id; x.opportunityId = id; x.status = "Confirmed"; x.note = b.note();
    return apps.save(x);
  }
  @Transactional @DeleteMapping("/applications/{id}")
  void withdraw(@PathVariable String id, Authentication a) {
    var o = opps.lock(id).orElseThrow(() -> fail(HttpStatus.NOT_FOUND, "Opportunity not found"));
    var x = apps.findByUserIdAndOpportunityId(me(a).id, id)
        .orElseThrow(() -> fail(HttpStatus.NOT_FOUND, "No application"));
    apps.delete(x);
    o.availableSlots++;
  }

  @GetMapping("/help-requests")
  List<HelpRequest> allRequests(
      @RequestParam(required = false) String status,
      @RequestParam(required = false) String category) {
    return requests.findAll().stream()
        .filter(r -> matchesExact(r.status, status))
        .filter(r -> matchesExact(r.category, category))
        .toList();
  }
  @GetMapping("/help-requests/mine") List<HelpRequest> myRequests(Authentication a) {
    return requests.findByUserId(me(a).id);
  }
  @GetMapping("/help-requests/{id}") HelpRequest requestById(@PathVariable Long id) {
    return requests.findById(id).orElseThrow(() -> fail(HttpStatus.NOT_FOUND, "Request not found"));
  }
  @PostMapping("/help-requests") HelpRequest create(@Valid @RequestBody NewRequest b, Authentication a) {
    var u = me(a);
    var r = new HelpRequest();
    r.userId = u.id; r.requesterName = u.name; r.status = "In Review";
    r.title = b.title(); r.category = b.category(); r.description = b.description();
    r.location = b.location(); r.urgency = b.urgency();
    return requests.save(r);
  }
  @Transactional @PatchMapping("/help-requests/{id}")
  HelpRequest editRequest(@PathVariable Long id, @Valid @RequestBody NewRequest b, Authentication a) {
    var u = me(a);
    var r = requests.findById(id).orElseThrow(() -> fail(HttpStatus.NOT_FOUND, "Request not found"));
    if (!Objects.equals(r.userId, u.id)) throw fail(HttpStatus.FORBIDDEN, "Not allowed to edit this request");
    if (!"In Review".equals(r.status)) throw fail(HttpStatus.CONFLICT, "Only requests in review can be edited");
    r.title = b.title(); r.category = b.category(); r.description = b.description();
    r.location = b.location(); r.urgency = b.urgency();
    return r;
  }
  @Transactional @DeleteMapping("/help-requests/{id}")
  void deleteRequest(@PathVariable Long id, Authentication a) {
    var u = me(a);
    var r = requests.findById(id).orElseThrow(() -> fail(HttpStatus.NOT_FOUND, "Request not found"));
    if (!Objects.equals(r.userId, u.id) && !"admin".equals(u.role)) {
      throw fail(HttpStatus.FORBIDDEN, "Not allowed to delete this request");
    }
    requests.delete(r);
  }
  @Transactional @PostMapping("/help-requests/{id}/pledge")
  HelpRequest pledge(@PathVariable Long id, Authentication a) {
    var r = requests.findById(id).orElseThrow(() -> fail(HttpStatus.NOT_FOUND, "Request not found"));
    r.pledgers.add(me(a).id);
    return r;
  }
  @Transactional @DeleteMapping("/help-requests/{id}/pledge")
  HelpRequest unpledge(@PathVariable Long id, Authentication a) {
    var r = requests.findById(id).orElseThrow(() -> fail(HttpStatus.NOT_FOUND, "Request not found"));
    r.pledgers.remove(me(a).id);
    return r;
  }
  @PostMapping("/contact") ContactMessage submitContact(@Valid @RequestBody NewContact b) {
    var m = new ContactMessage();
    m.name = b.name().trim();
    m.email = b.email().trim().toLowerCase();
    m.subject = b.subject().trim();
    m.message = b.message().trim();
    return contacts.save(m);
  }
  @GetMapping("/admin/contacts") List<ContactMessage> allContacts() { return contacts.findAll(); }
  @GetMapping("/admin/summary") Map<String, Long> adminSummary() {
    return Map.of(
        "users", users.count(),
        "opportunities", opps.count(),
        "applications", apps.count(),
        "helpRequests", requests.count());
  }
  @GetMapping("/admin/users") List<User> allUsers() { return users.findAll(); }
  @GetMapping("/admin/applications")
  List<Application> allApplications(@RequestParam(required = false) String status) {
    return apps.findAll().stream()
        .filter(a -> matchesExact(a.status, status))
        .toList();
  }
  @Transactional @PatchMapping("/admin/applications/{id}")
  Application updateApplicationStatus(@PathVariable Long id, @Valid @RequestBody ApplicationStatus b) {
    var x = apps.findById(id).orElseThrow(() -> fail(HttpStatus.NOT_FOUND, "Application not found"));
    x.status = b.status();
    return x;
  }
  @Transactional @PatchMapping("/admin/help-requests/{id}")
  HelpRequest status(@PathVariable Long id, @Valid @RequestBody Status b) {
    var r = requests.findById(id).orElseThrow(() -> fail(HttpStatus.NOT_FOUND, "Request not found"));
    r.status = b.status();
    return r;
  }
}
