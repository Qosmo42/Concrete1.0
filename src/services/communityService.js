import api from '@/api/apiClient';

export const communityService = {
  async getPosts({ roadId, category, topic, search = '', page = 1, limit = 20 } = {}) {
    let posts = await api.entities.Forum.list();
    if (roadId) posts = posts.filter((p) => p.road_id === roadId);
    const activeTopic = topic || category;
    if (activeTopic && activeTopic !== 'ALL' && activeTopic !== 'All') {
      posts = posts.filter((p) => p.topic === activeTopic);
    }
    if (search) {
      const q = search.toLowerCase();
      posts = posts.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.content.toLowerCase().includes(q) ||
          (p.road_name || '').toLowerCase().includes(q)
      );
    }
    const start = (page - 1) * limit;
    return {
      posts: posts.slice(start, start + limit),
      total: posts.length,
      page,
      totalPages: Math.max(1, Math.ceil(posts.length / limit)),
    };
  },

  async createPost(data) {
    return api.entities.Forum.create(data);
  },

  async votePost(id, direction = 'up') {
    return api.entities.Forum.vote(id, direction);
  },

  async addComment(id, content) {
    return api.entities.Forum.addComment(id, content);
  },

  async upvoteComment(postId, commentId) {
    return api.entities.Forum.upvoteComment(postId, commentId);
  },
};
