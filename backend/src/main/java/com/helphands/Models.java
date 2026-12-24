package com.helphands;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.persistence.*;
import java.time.Instant;
import java.util.*;

public class Models {
  @Entity(name = "Account") public static class User {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) public Long id;
    public String name, location, role;
    @Column(unique = true) public String email;
    @JsonIgnore public String password;
    @JsonIgnore public String token;
    @ElementCollection(fetch = FetchType.EAGER) public Set<String> savedIds = new HashSet<>();
  }
  @Entity(name = "Opportunity") public static class Opportunity {
    @Id public String id;
    public int availableSlots;
    @JsonIgnore @Column(length = 10000) public String json;
  }
  @Entity(name = "Application") @Table(uniqueConstraints = @UniqueConstraint(columnNames = {"userId", "opportunityId"}))
  public static class Application {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) public Long id;
    public Long userId;
    public String opportunityId, status;
    @Column(length = 1000) public String note;
    public Instant appliedAt = Instant.now();
  }
  @Entity(name = "HelpRequest") public static class HelpRequest {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) public Long id;
    @JsonIgnore public Long userId;
    public String title, category, location, urgency, status, requesterName;
    @Column(length = 2000) public String description;
    public Instant createdAt = Instant.now();
    @JsonIgnore @ElementCollection(fetch = FetchType.EAGER) public Set<Long> pledgers = new HashSet<>();
    public int getSupporters() { return pledgers.size(); }
  }
  @Entity(name = "ContactMessage") public static class ContactMessage {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) public Long id;
    public String name, email, subject;
    @Column(length = 2000) public String message;
    public Instant createdAt = Instant.now();
  }
}
