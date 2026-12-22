import Lean
import Std.Data.HashSet.Lemmas

open Lean

abbrev UserId := Nat
abbrev PostId := Nat

structure Edge where
  follower : UserId
  followed : UserId
  deriving DecidableEq, Hashable, FromJson, ToJson, Repr

instance : BEq Edge := ⟨fun a b => decide (a = b)⟩
instance : LawfulBEq Edge where
  eq_of_beq := by intro a b h; exact of_decide_eq_true h
  rfl := by intro a; exact decide_eq_true rfl

structure Post where
  id : PostId
  author : UserId
  body : String
  privatePost : Bool
  likes : List UserId := []
  deriving FromJson, ToJson, Repr

structure State where
  users : List UserId := []
  follows : List Edge := []
  posts : List Post := []
  deriving FromJson, ToJson, Repr

def empty : State := {}

def unique [BEq α] : List α → Bool
  | [] => true
  | x :: xs => !xs.contains x && unique xs

def valid (s : State) : Bool :=
  unique s.users &&
  unique s.follows &&
  unique (s.posts.map Post.id) &&
  s.follows.all (fun e =>
    s.users.contains e.follower && s.users.contains e.followed &&
    e.follower != e.followed) &&
  s.posts.all (fun p =>
    s.users.contains p.author && unique p.likes &&
    p.likes.all (fun u => s.users.contains u))

structure SNSCommand where
  action : String
  actor : UserId := 0
  target : Nat := 0
  body : String := ""
  privatePost : Bool := false
  deriving FromJson, ToJson, Repr

def visible (viewer : UserId) (p : Post) : Bool :=
  viewer == p.author || !p.privatePost

def feed (s : State) (viewer : UserId) : List Post :=
  if s.users.contains viewer then
    s.posts.filter (fun p => visible viewer p &&
      (viewer == p.author || s.follows.contains ⟨viewer, p.author⟩))
  else []

def removePost (s : State) (id : PostId) : State :=
  { s with posts := s.posts.filter (fun p => p.id != id) }

def candidate (s : State) (c : SNSCommand) : Option State := do
  if c.action == "register" then
    if c.actor == 0 || s.users.contains c.actor then none
    else some { s with users := c.actor :: s.users }
  else if !s.users.contains c.actor then none
  else
    match c.action with
    | "follow" =>
      if c.actor == c.target || !s.users.contains c.target then none
      else
        let e : Edge := ⟨c.actor, c.target⟩
        some { s with follows := if s.follows.contains e then s.follows else e :: s.follows }
    | "unfollow" =>
      some { s with follows := s.follows.filter (fun e => e != ⟨c.actor, c.target⟩) }
    | "post" =>
      if c.target == 0 || (s.posts.map Post.id).contains c.target || c.body.isEmpty then none
      else
        let p : Post := ⟨c.target, c.actor, c.body, c.privatePost, []⟩
        some { s with posts := p :: s.posts }
    | "delete" =>
      let p ← s.posts.find? (fun p => p.id == c.target)
      if p.author == c.actor then some (removePost s c.target) else none
    | "like" | "unlike" =>
      let p ← s.posts.find? (fun p => p.id == c.target)
      if !visible c.actor p then none
      else
        let likes := if c.action == "like" then
          if p.likes.contains c.actor then p.likes else c.actor :: p.likes
        else p.likes.filter (· != c.actor)
        some { s with posts := s.posts.map (fun q =>
          if q.id == c.target then { q with likes := likes } else q) }
    | _ => none

def checked (s : State) (c : SNSCommand) : Option State :=
  if valid s then
    match candidate s c with
    | some next => if valid next then some next else none
    | none => none
  else none

def step (s : State) (c : SNSCommand) : State :=
  (checked s c).getD s

theorem empty_valid : valid empty = true := by decide

theorem checked_valid (s next : State) (c : SNSCommand)
    (h : checked s c = some next) : valid next = true := by
  unfold checked at h
  split at h
  · split at h
    · split at h
      · cases h
        assumption
      · contradiction
    · contradiction
  · contradiction

theorem step_preserves_valid (s : State) (c : SNSCommand)
    (h : valid s = true) : valid (step s c) = true := by
  unfold step
  cases he : checked s c with
  | none => exact h
  | some next => exact checked_valid s next c he

def run (s : State) (commands : List SNSCommand) : State :=
  commands.foldl step s

theorem run_preserves_valid (s : State) (commands : List SNSCommand)
    (h : valid s = true) : valid (run s commands) = true := by
  induction commands generalizing s with
  | nil => exact h
  | cons c rest ih =>
    exact ih (step s c) (step_preserves_valid s c h)

theorem all_reachable_valid (commands : List SNSCommand) :
    valid (run empty commands) = true :=
  run_preserves_valid empty commands empty_valid

theorem feed_visible (s : State) (viewer : UserId) (p : Post)
    (h : p ∈ feed s viewer) : visible viewer p = true := by
  unfold feed at h
  split at h
  · have ht := (List.mem_filter.mp h).2
    simp only [Bool.and_eq_true] at ht
    exact ht.1
  · simp at h

theorem private_visible_only_to_author (viewer : UserId) (p : Post)
    (hprivate : p.privatePost = true) (hvisible : visible viewer p = true) :
    viewer = p.author := by
  simpa [visible, hprivate] using hvisible

theorem private_feed_only_to_author (s : State) (viewer : UserId) (p : Post)
    (h : p ∈ feed s viewer) (hp : p.privatePost = true) :
    viewer = p.author :=
  private_visible_only_to_author viewer p hp (feed_visible s viewer p h)

theorem removed_post_absent (s : State) (id : PostId) (p : Post)
    (h : p ∈ (removePost s id).posts) : p.id ≠ id := by
  have ht := (List.mem_filter.mp h).2
  simpa using ht

structure Request where
  state : State
  command : SNSCommand
  deriving FromJson

structure Response where
  ok : Bool
  state : State
  posts : List Post := []
  deriving ToJson

def handle (r : Request) : Response :=
  if !valid r.state then ⟨false, r.state, []⟩
  else if r.command.action == "validate" then ⟨true, r.state, []⟩
  else if r.command.action == "feed" then
    ⟨r.state.users.contains r.command.actor, r.state, feed r.state r.command.actor⟩
  else
    match checked r.state r.command with
    | some next => ⟨true, next, []⟩
    | none => ⟨false, r.state, []⟩

theorem unique_nodup [BEq α] [LawfulBEq α] (xs : List α) (h : unique xs = true) : xs.Nodup := by
  induction xs with
  | nil => simp
  | cons x xs ih =>
    simp [unique] at h
    exact List.nodup_cons.mpr ⟨h.1, ih h.2⟩

theorem valid_users_unique (s : State) (h : valid s = true) : s.users.Nodup := by
  apply unique_nodup
  simp only [valid, Bool.and_eq_true] at h
  exact h.1.1.1.1

theorem valid_post_ids_unique (s : State) (h : valid s = true) :
    (s.posts.map Post.id).Nodup := by
  apply unique_nodup
  simp only [valid, Bool.and_eq_true] at h
  exact h.1.1.2

theorem valid_follow_endpoints (s : State) (e : Edge)
    (h : valid s = true) (he : e ∈ s.follows) :
    e.follower ∈ s.users ∧ e.followed ∈ s.users ∧ e.follower ≠ e.followed := by
  have hall : s.follows.all (fun e =>
    s.users.contains e.follower && s.users.contains e.followed &&
    e.follower != e.followed) = true := by
    simp only [valid, Bool.and_eq_true] at h
    exact h.1.2
  have hv := List.all_eq_true.mp hall e he
  simpa [and_assoc] using hv

theorem valid_post_integrity (s : State) (p : Post)
    (h : valid s = true) (hp : p ∈ s.posts) :
    p.author ∈ s.users ∧ p.likes.Nodup ∧ ∀ u ∈ p.likes, u ∈ s.users := by
  have hall : s.posts.all (fun p =>
    s.users.contains p.author && unique p.likes &&
    p.likes.all (fun u => s.users.contains u)) = true := by
    simp only [valid, Bool.and_eq_true] at h
    exact h.2
  have hv := List.all_eq_true.mp hall p hp
  simp only [Bool.and_eq_true] at hv
  exact ⟨by simpa using hv.1.1, unique_nodup p.likes hv.1.2,
    fun u hu => by simpa using List.all_eq_true.mp hv.2 u hu⟩



theorem valid_follows_unique (s : State) (h : valid s = true) : s.follows.Nodup := by
  apply unique_nodup
  simp only [valid, Bool.and_eq_true] at h
  exact h.1.1.1.2


theorem handle_ok_valid (r : Request) (h : (handle r).ok = true) :
    valid (handle r).state = true := by
  unfold handle at *
  split
  · rename_i hv
    simp [hv] at h
  · rename_i hv
    have hs : valid r.state = true := by simpa using hv
    split
    · exact hs
    · split
      · exact hs
      · rename_i ha hf
        split
        · rename_i next he
          exact checked_valid r.state next r.command he
        · rename_i he
          simp [hv, ha, hf, he] at h

theorem handle_reject_unchanged (r : Request) (h : (handle r).ok = false) :
    (handle r).state = r.state := by
  unfold handle at *
  split
  · rfl
  · split
    · rfl
    · split
      · rfl
      · rename_i hv ha hf
        split
        · rename_i next he
          simp [hv, ha, hf, he] at h
        · rfl

theorem feed_membership (s : State) (viewer : UserId) (p : Post)
    (h : p ∈ feed s viewer) :
    viewer ∈ s.users ∧ p ∈ s.posts ∧
      (viewer = p.author ∨ (Edge.mk viewer p.author) ∈ s.follows) := by
  unfold feed at h
  split at h
  · rename_i hu
    have hm := List.mem_filter.mp h
    simp only [Bool.and_eq_true, Bool.or_eq_true] at hm
    exact ⟨by simpa using hu, hm.1, by simpa using hm.2.2⟩
  · simp at h

structure Invariant (s : State) : Prop where
  usersUnique : s.users.Nodup
  followsUnique : s.follows.Nodup
  postsUnique : (s.posts.map Post.id).Nodup
  edges : ∀ e ∈ s.follows, e.follower ∈ s.users ∧ e.followed ∈ s.users ∧ e.follower ≠ e.followed
  posts : ∀ p ∈ s.posts, p.author ∈ s.users ∧ p.likes.Nodup ∧ ∀ u ∈ p.likes, u ∈ s.users

theorem valid_invariant (s : State) (h : valid s = true) : Invariant s :=
  ⟨valid_users_unique s h, valid_follows_unique s h, valid_post_ids_unique s h,
    fun e he => valid_follow_endpoints s e h he, fun p hp => valid_post_integrity s p h hp⟩

theorem nodup_unique [BEq α] [LawfulBEq α] (xs : List α) (h : xs.Nodup) : unique xs = true := by
  induction xs with
  | nil => rfl
  | cons x xs ih =>
    have hn := List.nodup_cons.mp h
    simp [unique, hn.1, ih hn.2]

theorem invariant_valid (s : State) (h : Invariant s) : valid s = true := by
  unfold valid
  simp only [Bool.and_eq_true]
  refine ⟨⟨⟨⟨nodup_unique _ h.usersUnique, nodup_unique _ h.followsUnique⟩,
    nodup_unique _ h.postsUnique⟩, ?_⟩, ?_⟩
  · apply List.all_eq_true.mpr
    intro e he
    have hv := h.edges e he
    simpa [and_assoc] using hv
  · apply List.all_eq_true.mpr
    intro p hp
    have hv := h.posts p hp
    simp only [Bool.and_eq_true]
    exact ⟨⟨by simpa using hv.1, nodup_unique _ hv.2.1⟩,
      List.all_eq_true.mpr (fun u hu => by simpa using hv.2.2 u hu)⟩

def addUser (s : State) (u : UserId) : State := { s with users := u :: s.users }

theorem addUser_invariant (s : State) (h : Invariant s) (u : UserId) (hu : u ∉ s.users) :
    Invariant (addUser s u) := by
  refine ⟨List.nodup_cons.mpr ⟨hu, h.usersUnique⟩, h.followsUnique, h.postsUnique, ?_, ?_⟩
  · intro e he
    have hv := h.edges e he
    exact ⟨List.mem_cons_of_mem _ hv.1, List.mem_cons_of_mem _ hv.2.1, hv.2.2⟩
  · intro p hp
    have hv := h.posts p hp
    exact ⟨List.mem_cons_of_mem _ hv.1, hv.2.1, fun x hx => List.mem_cons_of_mem _ (hv.2.2 x hx)⟩

def addEdge (s : State) (e : Edge) : State := { s with follows := e :: s.follows }

theorem addEdge_invariant (s : State) (h : Invariant s) (e : Edge) (he : e ∉ s.follows)
    (ha : e.follower ∈ s.users) (hb : e.followed ∈ s.users) (hne : e.follower ≠ e.followed) :
    Invariant (addEdge s e) := by
  refine ⟨h.usersUnique, List.nodup_cons.mpr ⟨he, h.followsUnique⟩, h.postsUnique, ?_, h.posts⟩
  intro x hx
  change x ∈ e :: s.follows at hx
  rcases List.mem_cons.mp hx with rfl | hx
  · exact ⟨ha, hb, hne⟩
  · exact h.edges x hx

def removeEdge (s : State) (e : Edge) : State :=
  { s with follows := s.follows.filter (· != e) }

theorem removeEdge_invariant (s : State) (h : Invariant s) (e : Edge) :
    Invariant (removeEdge s e) :=
  ⟨h.usersUnique, List.filter_sublist.nodup h.followsUnique, h.postsUnique,
    fun x hx => h.edges x (List.mem_filter.mp hx).1, h.posts⟩

def addPost (s : State) (p : Post) : State := { s with posts := p :: s.posts }

theorem addPost_invariant (s : State) (h : Invariant s) (p : Post)
    (hi : p.id ∉ s.posts.map Post.id)
    (hp : p.author ∈ s.users ∧ p.likes.Nodup ∧ ∀ u ∈ p.likes, u ∈ s.users) :
    Invariant (addPost s p) := by
  refine ⟨h.usersUnique, h.followsUnique, List.nodup_cons.mpr ⟨hi, h.postsUnique⟩, h.edges, ?_⟩
  intro x hx
  change x ∈ p :: s.posts at hx
  rcases List.mem_cons.mp hx with rfl | hx
  · exact hp
  · exact h.posts x hx

theorem removePost_invariant (s : State) (h : Invariant s) (id : PostId) :
    Invariant (removePost s id) :=
  ⟨h.usersUnique, h.followsUnique, (List.filter_sublist.map Post.id).nodup h.postsUnique,
    h.edges, fun p hp => h.posts p (List.mem_filter.mp hp).1⟩

def updateLikes (s : State) (id : PostId) (likes : List UserId) : State :=
  { s with posts := s.posts.map (fun p => if p.id == id then { p with likes := likes } else p) }

theorem updateLikes_invariant (s : State) (h : Invariant s) (id : PostId) (likes : List UserId)
    (hn : likes.Nodup) (hu : ∀ u ∈ likes, u ∈ s.users) :
    Invariant (updateLikes s id likes) := by
  refine ⟨h.usersUnique, h.followsUnique, ?_, h.edges, ?_⟩
  · change (List.map Post.id (List.map (fun p : Post => if p.id == id then {p with likes := likes} else p) s.posts)).Nodup
    rw [List.map_map]
    have he : (Post.id ∘ fun p : Post => if p.id == id then {p with likes := likes} else p) = Post.id := by
      funext p
      simp only [Function.comp_apply]
      split <;> rfl
    rw [he]
    exact h.postsUnique
  · intro p hp
    obtain ⟨q, hq, he⟩ := List.mem_map.mp hp
    have hv := h.posts q hq
    split at he
    · subst p
      exact ⟨hv.1, hn, hu⟩
    · subst p
      exact hv

abbrev VerifiedState := { s : State // Invariant s }

def uniqueHashAux [BEq α] [Hashable α] (seen : Std.HashSet α) : List α → Bool
  | [] => true
  | x :: xs => !seen.contains x && uniqueHashAux (seen.insert x) xs

theorem uniqueHashAux_correct [BEq α] [Hashable α] [LawfulBEq α]
    (seen : Std.HashSet α) (xs : List α) :
    uniqueHashAux seen xs = true ↔ xs.Nodup ∧ ∀ x ∈ xs, seen.contains x = false := by
  induction xs generalizing seen with
  | nil => simp [uniqueHashAux]
  | cons x xs ih =>
    simp only [uniqueHashAux, Bool.and_eq_true, Bool.not_eq_true, ih, List.nodup_cons]
    constructor
    · rintro ⟨hx, hn, hrest⟩
      refine ⟨⟨?_, hn⟩, ?_⟩
      · intro hm
        have hv := hrest x hm
        simp [Std.HashSet.contains_insert] at hv
      · intro y hy
        rcases List.mem_cons.mp hy with rfl | hy
        · simpa using hx
        · have hv := hrest y hy
          simp [Std.HashSet.contains_insert] at hv
          exact hv.2
    · rintro ⟨⟨hx, hn⟩, hrest⟩
      refine ⟨by simpa using hrest x (by simp), hn, ?_⟩
      intro y hy
      have hne : x ≠ y := by intro he; subst y; exact hx hy
      simp [Std.HashSet.contains_insert, hne, hrest y (List.mem_cons_of_mem _ hy)]

def uniqueHash [BEq α] [Hashable α] (xs : List α) : Bool :=
  uniqueHashAux ∅ xs

theorem uniqueHash_eq_unique [BEq α] [Hashable α] [LawfulBEq α] (xs : List α) :
    uniqueHash xs = unique xs := by
  apply Bool.eq_iff_iff.mpr
  rw [uniqueHash, uniqueHashAux_correct]
  simp only [Std.HashSet.contains_empty, implies_true, and_true]
  exact ⟨nodup_unique xs, unique_nodup xs⟩

def fastValid (s : State) : Bool :=
  let users := Std.HashSet.ofList s.users
  uniqueHash s.users &&
  uniqueHash s.follows &&
  uniqueHash (s.posts.map Post.id) &&
  s.follows.all (fun e =>
    users.contains e.follower && users.contains e.followed && e.follower != e.followed) &&
  s.posts.all (fun p =>
    users.contains p.author && uniqueHash p.likes && p.likes.all (fun u => users.contains u))

theorem fastValid_eq_valid (s : State) : fastValid s = valid s := by
  simp only [fastValid, valid, uniqueHash_eq_unique, Std.HashSet.contains_ofList]

def restore (s : State) : Option VerifiedState :=
  if h : fastValid s = true then some ⟨s, valid_invariant s (by simpa [fastValid_eq_valid] using h)⟩ else none

structure Mutation (base : VerifiedState) where
  next : VerifiedState
  changed : Bool
  unchanged : changed = false → next = base

def Mutation.noop (base : VerifiedState) : Mutation base :=
  ⟨base, false, fun _ => rfl⟩

def Mutation.change (base next : VerifiedState) : Mutation base :=
  ⟨next, true, by intro h; contradiction⟩

theorem mutation_noop_safe (base : VerifiedState) (m : Mutation base)
    (h : m.changed = false) : m.next = base := m.unchanged h

def prepareMutation (v : VerifiedState) (c : SNSCommand) : Option (Mutation v) := do
  let s := v.val
  let h := v.property
  if c.action == "register" then
    if c.actor == 0 then none
    else if hu : c.actor ∈ s.users then none
    else some (Mutation.change v ⟨addUser s c.actor, addUser_invariant s h c.actor hu⟩)
  else if ha : c.actor ∈ s.users then
    match c.action with
    | "follow" =>
      if hn : c.actor = c.target then none
      else if hb : c.target ∈ s.users then
        let e : Edge := ⟨c.actor, c.target⟩
        if he : e ∈ s.follows then some (Mutation.noop v)
        else some (Mutation.change v ⟨addEdge s e, addEdge_invariant s h e he ha hb hn⟩)
      else none
    | "unfollow" =>
      let e : Edge := ⟨c.actor, c.target⟩
      if e ∈ s.follows then some (Mutation.change v ⟨removeEdge s e, removeEdge_invariant s h e⟩)
      else some (Mutation.noop v)
    | "post" =>
      if c.target == 0 || c.body.isEmpty then none
      else if hi : c.target ∈ s.posts.map Post.id then none
      else
        let p : Post := ⟨c.target, c.actor, c.body, c.privatePost, []⟩
        some (Mutation.change v ⟨addPost s p, addPost_invariant s h p hi ⟨ha, List.nodup_nil, fun u hu => False.elim (List.not_mem_nil hu)⟩⟩)
    | "delete" =>
      let p ← s.posts.find? (fun p => p.id == c.target)
      if p.author == c.actor then some (Mutation.change v ⟨removePost s c.target, removePost_invariant s h c.target⟩)
      else none
    | "like" | "unlike" =>
      match hp : s.posts.find? (fun p => p.id == c.target) with
      | none => none
      | some p =>
        if !visible c.actor p then none
        else
          let hv := h.posts p (List.mem_of_find?_eq_some hp)
          if c.action == "like" then
            if he : c.actor ∈ p.likes then some (Mutation.noop v)
            else some (Mutation.change v ⟨updateLikes s c.target (c.actor :: p.likes),
              updateLikes_invariant s h c.target _ (List.nodup_cons.mpr ⟨he, hv.2.1⟩)
                (by intro u hu; rcases List.mem_cons.mp hu with rfl | hu
                    · exact ha
                    · exact hv.2.2 u hu)⟩)
          else if c.actor ∈ p.likes then
            let likes := p.likes.filter (· != c.actor)
            some (Mutation.change v ⟨updateLikes s c.target likes, updateLikes_invariant s h c.target likes
              (List.filter_sublist.nodup hv.2.1) (fun u hu => hv.2.2 u (List.mem_filter.mp hu).1)⟩)
          else some (Mutation.noop v)
    | _ => none
  else none

def fastCandidate (v : VerifiedState) (c : SNSCommand) : Option VerifiedState :=
  (prepareMutation v c).map Mutation.next

theorem fastCandidate_preserves_valid (v next : VerifiedState) (c : SNSCommand)
    (_ : fastCandidate v c = some next) : valid next.val = true :=
  invariant_valid next.val next.property

def fastStep (s : VerifiedState) (c : SNSCommand) : VerifiedState :=
  (fastCandidate s c).getD s

theorem fast_reachable_valid (v : VerifiedState) (cs : List SNSCommand) :
    valid (cs.foldl fastStep v).val = true :=
  invariant_valid _ (cs.foldl fastStep v).property

def following (s : State) (viewer : UserId) : List UserId :=
  (s.follows.filter (fun e => e.follower == viewer)).map Edge.followed

theorem following_contains (s : State) (viewer author : UserId) :
    (following s viewer).contains author = s.follows.contains ⟨viewer, author⟩ := by
  apply Bool.eq_iff_iff.mpr
  simp only [List.contains_iff_mem, following, List.mem_map, List.mem_filter, beq_iff_eq]
  constructor
  · rintro ⟨⟨a,b⟩, ⟨he, ha⟩, hb⟩
    simp at ha hb
    simpa [ha, hb] using he
  · intro he
    exact ⟨⟨viewer, author⟩, ⟨he, rfl⟩, rfl⟩

def fastFeed (s : State) (viewer : UserId) : List Post :=
  if s.users.contains viewer then
    let authors := Std.HashSet.ofList (following s viewer)
    s.posts.filter (fun p => visible viewer p && (viewer == p.author || authors.contains p.author))
  else []

theorem fastFeed_eq_feed (s : State) (viewer : UserId) : fastFeed s viewer = feed s viewer := by
  simp only [fastFeed, feed, Std.HashSet.contains_ofList, following_contains]

structure CachedFeed (s : State) (viewer : UserId) where
  posts : List Post
  correct : posts = feed s viewer

def verifiedFeed (s : State) (viewer : UserId) : CachedFeed s viewer :=
  ⟨fastFeed s viewer, fastFeed_eq_feed s viewer⟩

theorem cached_feed_private (s : State) (viewer : UserId) (cache : CachedFeed s viewer)
    (p : Post) (h : p ∈ cache.posts) (hp : p.privatePost = true) : viewer = p.author := by
  rw [cache.correct] at h
  exact private_feed_only_to_author s viewer p h hp

theorem cached_feed_survives_noop (v : VerifiedState) (viewer : UserId)
    (cache : CachedFeed v.val viewer) (m : Mutation v) (h : m.changed = false) :
    cache.posts = feed m.next.val viewer := by
  rw [mutation_noop_safe v m h]
  exact cache.correct

theorem removeEdge_absent (s : State) (e : Edge) (h : e ∉ s.follows) : removeEdge s e = s := by
  have he : s.follows.filter (· != e) = s.follows := List.filter_eq_self.mpr (by
    intro x hx
    have hne : x ≠ e := by intro he; subst x; exact h hx
    simpa using hne)
  simp [removeEdge, he]

theorem unlike_absent (likes : List UserId) (u : UserId) (h : u ∉ likes) :
    likes.filter (· != u) = likes := List.filter_eq_self.mpr (by
      intro x hx
      have hne : x ≠ u := by intro he; subst x; exact h hx
      simpa using hne)


structure LiveRequest where
  state : Option State := none
  command : SNSCommand
  deriving FromJson

structure LiveResponse where
  ok : Bool
  state : Option State := none
  posts : List Post := []
  changed : Bool := false
  deriving ToJson

structure Session where
  current : VerifiedState
  pending : Option VerifiedState := none

def initialSession : Session := ⟨⟨empty, valid_invariant empty empty_valid⟩, none⟩

def liveHandle (session : Session) (r : LiveRequest) : Session × LiveResponse :=
  if r.command.action == "validate" then
    match r.state.bind restore with
    | some v => (⟨v, none⟩, ⟨true, none, [], false⟩)
    | none => (session, ⟨false, none, [], false⟩)
  else if r.command.action == "commit" then
    match session.pending with
    | some v => (⟨v, none⟩, ⟨true, none, [], false⟩)
    | none => (session, ⟨false, none, [], false⟩)
  else if r.command.action == "abort" then
    (⟨session.current, none⟩, ⟨true, none, [], false⟩)
  else if r.command.action == "snapshot" then
    (session, ⟨true, some session.current.val, [], false⟩)
  else
    match session.pending with
    | some _ => (session, ⟨false, none, [], false⟩)
    | none =>
      if r.command.action == "feed" then
        let s := session.current.val
        (session, ⟨s.users.contains r.command.actor, none, (verifiedFeed s r.command.actor).posts, false⟩)
      else
        match prepareMutation session.current r.command with
        | some mutation =>
          if mutation.changed then (⟨session.current, some mutation.next⟩, ⟨true, none, [], true⟩)
          else (session, ⟨true, none, [], false⟩)
        | none => (session, ⟨false, none, [], false⟩)

theorem live_current_valid (session : Session) (r : LiveRequest) :
    valid (liveHandle session r).1.current.val = true :=
  invariant_valid _ (liveHandle session r).1.current.property

theorem live_pending_valid (session : Session) (r : LiveRequest) (next : VerifiedState)
    (_ : (liveHandle session r).1.pending = some next) : valid next.val = true :=
  invariant_valid _ next.property

def main : IO Unit := do
  let stdin ← IO.getStdin
  let stdout ← IO.getStdout
  let mut session := initialSession
  repeat
    let line ← stdin.getLine
    if line.isEmpty then break
    let result := (Json.parse line).bind (fromJson? (α := LiveRequest))
    let (next, output) := match result with
      | .ok r =>
        let (next, response) := liveHandle session r
        (next, toJson response)
      | .error msg => (session, Json.mkObj [("error", toJson msg)])
    session := next
    stdout.putStrLn output.compress
    stdout.flush


theorem committed_state_valid (session : Session) (next : VerifiedState)
    (h : session.pending = some next) :
    (liveHandle session ⟨none, {action := "commit"}⟩).1.current = next := by
  simp [liveHandle, h]

theorem aborted_state_unchanged (session : Session) :
    (liveHandle session ⟨none, {action := "abort"}⟩).1.current = session.current := by
  simp [liveHandle]

theorem fast_feed_private (v : VerifiedState) (viewer : UserId) (p : Post)
    (h : p ∈ fastFeed v.val viewer) (hp : p.privatePost = true) : viewer = p.author := by
  rw [fastFeed_eq_feed] at h
  exact private_feed_only_to_author v.val viewer p h hp



theorem feed_addUser_existing (s : State) (u viewer : UserId) (h : viewer ∈ s.users) :
    feed (addUser s u) viewer = feed s viewer := by
  simp [feed, addUser, List.contains_iff_mem, h]

theorem feed_addEdge_other (s : State) (e : Edge) (viewer : UserId)
    (h : e.follower ≠ viewer) : feed (addEdge s e) viewer = feed s viewer := by
  unfold feed addEdge
  simp only
  have he (author : UserId) : (e :: s.follows).contains ⟨viewer, author⟩ =
      s.follows.contains ⟨viewer, author⟩ := by
    apply Bool.eq_iff_iff.mpr
    simp only [List.contains_iff_mem, List.mem_cons]
    constructor
    · rintro (hx | hx)
      · exact False.elim (h (congrArg Edge.follower hx.symm))
      · exact hx
    · exact Or.inr
  simp only [he]

theorem feed_removeEdge_other (s : State) (e : Edge) (viewer : UserId)
    (h : e.follower ≠ viewer) : feed (removeEdge s e) viewer = feed s viewer := by
  unfold feed removeEdge
  simp only
  have he (author : UserId) : (s.follows.filter (· != e)).contains ⟨viewer, author⟩ =
      s.follows.contains ⟨viewer, author⟩ := by
    apply Bool.eq_iff_iff.mpr
    simp only [List.contains_iff_mem, List.mem_filter]
    refine ⟨And.left, fun hx => ⟨hx, ?_⟩⟩
    have hne : (Edge.mk viewer author) ≠ e := by
      intro he
      exact h (congrArg Edge.follower he.symm)
    simpa using hne
  simp only [he]

theorem feed_addPost_hidden (s : State) (p : Post) (viewer : UserId)
    (h : (visible viewer p && (viewer == p.author || s.follows.contains ⟨viewer,p.author⟩)) = false) :
    feed (addPost s p) viewer = feed s viewer := by
  unfold feed addPost
  simp only [List.filter_cons, h, Bool.false_eq_true, if_false]

theorem feed_addPost_private_other (s : State) (p : Post) (viewer : UserId)
    (hp : p.privatePost = true) (ha : viewer ≠ p.author) :
    feed (addPost s p) viewer = feed s viewer := by
  apply feed_addPost_hidden
  simp [visible, hp, ha]

theorem feed_addPost_unfollowed (s : State) (p : Post) (viewer : UserId)
    (ha : viewer ≠ p.author) (hf : (Edge.mk viewer p.author) ∉ s.follows) :
    feed (addPost s p) viewer = feed s viewer := by
  apply feed_addPost_hidden
  simp [ha, List.contains_iff_mem, hf]

theorem feed_removePost_unseen (s : State) (viewer : UserId) (id : PostId)
    (h : ∀ p ∈ feed s viewer, p.id ≠ id) : feed (removePost s id) viewer = feed s viewer := by
  unfold feed at h ⊢
  unfold removePost
  simp only
  split
  · rename_i hv
    simp only [hv, if_true] at h
    rw [List.filter_filter]
    have he : (s.posts.filter (fun p =>
        visible viewer p && (viewer == p.author || s.follows.contains ⟨viewer, p.author⟩))).filter
        (fun p => p.id != id) =
      s.posts.filter (fun p => visible viewer p && (viewer == p.author || s.follows.contains ⟨viewer, p.author⟩)) :=
      List.filter_eq_self.mpr (fun p hp => by simpa using h p hp)
    rw [List.filter_filter] at he
    simpa [Bool.and_comm] using he
  · rfl

theorem feed_updateLikes_unseen (s : State) (viewer : UserId) (id : PostId) (likes : List UserId)
    (h : ∀ p ∈ feed s viewer, p.id ≠ id) : feed (updateLikes s id likes) viewer = feed s viewer := by
  unfold feed at h ⊢
  unfold updateLikes
  simp only
  split
  · rename_i hv
    simp only [hv, if_true] at h
    rw [List.filter_map]
    have he : ((fun p : Post => visible viewer p && (viewer == p.author || s.follows.contains ⟨viewer,p.author⟩)) ∘
      (fun p : Post => if p.id == id then {p with likes := likes} else p)) =
      (fun p : Post => visible viewer p && (viewer == p.author || s.follows.contains ⟨viewer,p.author⟩)) := by
      funext p
      simp only [Function.comp_apply]
      split <;> rfl
    rw [he]
    have hm : (s.posts.filter (fun p => visible viewer p &&
        (viewer == p.author || s.follows.contains ⟨viewer,p.author⟩))).map
        (fun p => if p.id == id then {p with likes := likes} else p) =
        (s.posts.filter (fun p => visible viewer p &&
        (viewer == p.author || s.follows.contains ⟨viewer,p.author⟩))).map _root_.id := by
      apply List.map_congr_left
      intro p hp
      simp [h p hp]
    simpa using hm
  · rfl


-- Credential relation mirrors the SQLite tokens table. Hashes are opaque
-- identifiers; generation and hashing are provided by the Go runtime.
structure TokenBinding where
  hash : String
  owner : UserId

structure CredentialInvariant (s : State) (tokens : List TokenBinding) : Prop where
  uniqueHashes : (tokens.map TokenBinding.hash).Nodup
  owners : ∀ t ∈ tokens, t.owner ∈ s.users

def revokeOtherCredentials (tokens : List TokenBinding) (owner : UserId) (keep : String) :
    List TokenBinding :=
  tokens.filter (fun t => t.owner != owner || t.hash == keep)

theorem issue_credential_preserves (s : State) (tokens : List TokenBinding) (t : TokenBinding)
    (h : CredentialInvariant s tokens) (ho : t.owner ∈ s.users)
    (hh : t.hash ∉ tokens.map TokenBinding.hash) : CredentialInvariant s (t :: tokens) := by
  refine ⟨List.nodup_cons.mpr ⟨hh, h.uniqueHashes⟩, ?_⟩
  intro x hx
  rcases List.mem_cons.mp hx with rfl | hx
  · exact ho
  · exact h.owners x hx

theorem revoke_credentials_preserves (s : State) (tokens : List TokenBinding)
    (h : CredentialInvariant s tokens) (owner : UserId) (keep : String) :
    CredentialInvariant s (revokeOtherCredentials tokens owner keep) :=
  ⟨(List.filter_sublist.map TokenBinding.hash).nodup h.uniqueHashes,
    fun t ht => h.owners t (List.mem_filter.mp ht).1⟩

theorem revoke_keeps_current (tokens : List TokenBinding) (t : TokenBinding)
    (h : t ∈ tokens) : t ∈ revokeOtherCredentials tokens t.owner t.hash := by
  exact List.mem_filter.mpr ⟨h, by simp⟩

theorem revoke_keeps_other_owner (tokens : List TokenBinding) (t : TokenBinding)
    (owner : UserId) (keep : String) (h : t ∈ tokens) (hne : t.owner ≠ owner) :
    t ∈ revokeOtherCredentials tokens owner keep := by
  exact List.mem_filter.mpr ⟨h, by simp [hne]⟩

theorem revoke_removes_old (tokens : List TokenBinding) (t : TokenBinding)
    (owner : UserId) (keep : String) (ho : t.owner = owner) (hn : t.hash ≠ keep) :
    t ∉ revokeOtherCredentials tokens owner keep := by
  intro hm
  have hp := (List.mem_filter.mp hm).2
  simp [ho, hn] at hp

-- Arithmetic bounds used by the NASM HTTP parser. A 16-lane CRLFCRLF
-- comparison starts four overlapping 16-byte loads at offsets 0 through 3.
-- The assembly enforces the window bounds before each vector or scalar read.
theorem http_simd_marker_load_in_bounds (n start lane shift : Nat)
    (window : start + 19 ≤ n) (laneBound : lane < 16) (shiftBound : shift < 4) :
    start + lane + shift < n := by omega

theorem http_scalar_marker_load_in_bounds (n start byte : Nat)
    (window : start + 4 ≤ n) (byteBound : byte < 4) :
    start + byte < n := by omega

theorem http_simd_value_load_in_bounds (n start lane : Nat)
    (window : start + 16 ≤ n) (laneBound : lane < 16) :
    start + lane < n := by omega

theorem http_marker_vector_guard (n start : Nat)
    (enoughCandidates : 16 ≤ n - start - 3) :
    start + 19 ≤ n := by omega

-- AVX2 processes 32 candidate positions using four overlapping 32-byte loads.
theorem http_avx2_marker_load_in_bounds (n start lane shift : Nat)
    (window : start + 35 ≤ n) (laneBound : lane < 32) (shiftBound : shift < 4) :
    start + lane + shift < n := by omega

theorem http_avx2_marker_vector_guard (n start : Nat)
    (enoughCandidates : 32 ≤ n - start - 3) :
    start + 35 ≤ n := by omega

theorem http_avx2_value_load_in_bounds (n start lane : Nat)
    (window : start + 32 ≤ n) (laneBound : lane < 32) :
    start + lane < n := by omega

-- Numeric parsing compares the accumulated unsigned result against its limit
-- after checking multiply/add overflow, so accepted values fit the HTTP bound.
theorem http_decimal_accepted_bound (acc digit limit : Nat)
    (h : acc * 10 + digit ≤ limit) (limitBound : limit < 2^64) :
    acc * 10 + digit < 2^64 := by omega
