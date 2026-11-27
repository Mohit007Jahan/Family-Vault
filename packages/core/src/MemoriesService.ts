import {
  IMemoryRepository,
  IUserRepository,
  TimelinePost,
  Album,
} from '@familyvault/domain';
import { UUID } from '@familyvault/shared-types';
import { generateSecureId } from '@familyvault/crypto';

export class MemoriesService {
  private changeListeners: Array<() => void> = [];
  // Tracks reactors: postId -> Map<emoji, Set<userId>>
  private reactorIds = new Map<string, Map<string, Set<string>>>();

  constructor(
    private readonly memoryRepo: IMemoryRepository,
    private readonly userRepo: IUserRepository
  ) {}

  addChangeListener(listener: () => void): () => void {
    this.changeListeners.push(listener);
    return () => {
      this.removeChangeListener(listener);
    };
  }

  removeChangeListener(listener: () => void): void {
    this.changeListeners = this.changeListeners.filter(l => l !== listener);
  }

  private notifyChanges(): void {
    for (const listener of this.changeListeners) {
      try {
        listener();
      } catch {}
    }
  }

  normalizeMediaUri(uri: string): { type: 'local_file' | 'preset' | 'unknown'; uri: string } {
    const trimmed = (uri || '').trim();
    if (trimmed.startsWith('file://') || trimmed.startsWith('content://')) {
      return { type: 'local_file', uri: trimmed };
    }
    if (trimmed.startsWith('preset://')) {
      return { type: 'preset', uri: trimmed };
    }
    return { type: 'unknown', uri: trimmed };
  }

  async getTimelinePosts(): Promise<TimelinePost[]> {
    return this.memoryRepo.getTimelinePosts();
  }

  async getPostsByAlbum(albumId: UUID): Promise<TimelinePost[]> {
    const all = await this.memoryRepo.getTimelinePosts();
    return all.filter(p => p.albumId === albumId);
  }

  async createTimelinePost(
    caption: string,
    mediaUris: string[] = [],
    albumId?: UUID
  ): Promise<TimelinePost> {
    const user = await this.userRepo.getCurrentUser();

    // Preserve real file references (file:// and content://) without alteration
    const cleanMediaUris = mediaUris.map(u => this.normalizeMediaUri(u).uri);

    const post = new TimelinePost({
      id: generateSecureId('mem'),
      authorUserId: user?.id || 'anon',
      caption: caption.trim(),
      mediaUris: cleanMediaUris,
      albumId,
      reactionCounts: {},
      commentCount: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    await this.memoryRepo.saveTimelinePost(post);

    if (albumId) {
      try {
        const albums = await this.memoryRepo.getAlbums();
        const alb = albums.find(a => a.id === albumId);
        if (alb) {
          const updatedAlb = new Album({
            id: alb.id,
            title: alb.title,
            description: alb.description,
            coverMediaUri: alb.coverMediaUri || cleanMediaUris[0],
            mediaCount: (alb.mediaCount || 0) + 1,
            creatorUserId: alb.creatorUserId,
            createdAt: alb.createdAt,
          });
          await this.memoryRepo.saveAlbum(updatedAlb);
        }
      } catch {}
    }

    this.notifyChanges();
    return post;
  }

  hasUserReacted(postId: UUID, emoji: string, userId?: UUID): boolean {
    const postMap = this.reactorIds.get(postId);
    if (!postMap) return false;
    const emojiReactors = postMap.get(emoji);
    if (!emojiReactors) return false;
    return userId ? emojiReactors.has(userId) : false;
  }

  async reactToPost(postId: UUID, emoji: string, userId?: UUID): Promise<void> {
    let reactorId = userId;
    if (!reactorId) {
      const currentUser = await this.userRepo.getCurrentUser();
      reactorId = currentUser?.id || 'anon_user';
    }

    // Ensure reactor map for this post
    let postMap = this.reactorIds.get(postId);
    if (!postMap) {
      postMap = new Map<string, Set<string>>();
      this.reactorIds.set(postId, postMap);
    }

    let emojiReactors = postMap.get(emoji);
    if (!emojiReactors) {
      emojiReactors = new Set<string>();
      postMap.set(emoji, emojiReactors);
    }

    const posts = await this.memoryRepo.getTimelinePosts();
    const post = posts.find(p => p.id === postId);
    if (!post) return;

    // Toggle reaction: un-react if already reacted
    if (emojiReactors.has(reactorId)) {
      emojiReactors.delete(reactorId);
      post.removeReaction(emoji);
      await this.memoryRepo.saveTimelinePost(post);
      this.notifyChanges();
      return;
    }

    emojiReactors.add(reactorId);
    post.addReaction(emoji);
    await this.memoryRepo.saveTimelinePost(post);
    this.notifyChanges();
  }

  async addCommentToPost(postId: UUID, text: string, authorName?: string): Promise<TimelinePost> {
    const posts = await this.memoryRepo.getTimelinePosts();
    const post = posts.find(p => p.id === postId);
    if (!post) {
      throw new Error('Post not found');
    }
    const currentUser = await this.userRepo.getCurrentUser();
    const comment = {
      id: generateSecureId('cmt'),
      authorUserId: currentUser?.id || 'anon',
      authorName: authorName || currentUser?.familyNickname || currentUser?.fullName || 'Family Member',
      text: text.trim(),
      createdAt: Date.now(),
    };
    post.addComment(comment);
    await this.memoryRepo.saveTimelinePost(post);
    this.notifyChanges();
    return post;
  }

  async deleteCommentFromPost(postId: UUID, commentId: UUID): Promise<TimelinePost> {
    const posts = await this.memoryRepo.getTimelinePosts();
    const post = posts.find(p => p.id === postId);
    if (!post) {
      throw new Error('Post not found');
    }
    post.deleteComment(commentId);
    await this.memoryRepo.saveTimelinePost(post);
    this.notifyChanges();
    return post;
  }

  async updateTimelinePost(postId: UUID, caption: string, albumId?: UUID): Promise<TimelinePost> {
    const posts = await this.memoryRepo.getTimelinePosts();
    const post = posts.find(p => p.id === postId);
    if (!post) {
      throw new Error('Post not found');
    }
    const oldAlbumId = post.albumId;
    post.props.caption = caption.trim();
    post.props.albumId = albumId;
    post.props.updatedAt = Date.now();
    await this.memoryRepo.saveTimelinePost(post);

    if (oldAlbumId !== albumId) {
      try {
        const albums = await this.memoryRepo.getAlbums();
        if (oldAlbumId) {
          const oldAlb = albums.find(a => a.id === oldAlbumId);
          if (oldAlb && oldAlb.mediaCount > 0) {
            await this.memoryRepo.saveAlbum(new Album({
              id: oldAlb.id,
              title: oldAlb.title,
              description: oldAlb.description,
              coverMediaUri: oldAlb.coverMediaUri,
              mediaCount: Math.max(0, oldAlb.mediaCount - 1),
              creatorUserId: oldAlb.creatorUserId,
              createdAt: oldAlb.createdAt,
            }));
          }
        }
        if (albumId) {
          const newAlb = albums.find(a => a.id === albumId);
          if (newAlb) {
            await this.memoryRepo.saveAlbum(new Album({
              id: newAlb.id,
              title: newAlb.title,
              description: newAlb.description,
              coverMediaUri: newAlb.coverMediaUri || post.mediaUris[0],
              mediaCount: (newAlb.mediaCount || 0) + 1,
              creatorUserId: newAlb.creatorUserId,
              createdAt: newAlb.createdAt,
            }));
          }
        }
      } catch {}
    }

    this.notifyChanges();
    return post;
  }

  async deleteTimelinePost(postId: UUID): Promise<void> {
    const posts = await this.memoryRepo.getTimelinePosts();
    const post = posts.find(p => p.id === postId);
    if (post && post.albumId) {
      try {
        const albums = await this.memoryRepo.getAlbums();
        const alb = albums.find(a => a.id === post.albumId);
        if (alb && alb.mediaCount > 0) {
          const updatedAlb = new Album({
            id: alb.id,
            title: alb.title,
            description: alb.description,
            coverMediaUri: alb.coverMediaUri,
            mediaCount: Math.max(0, alb.mediaCount - 1),
            creatorUserId: alb.creatorUserId,
            createdAt: alb.createdAt,
          });
          await this.memoryRepo.saveAlbum(updatedAlb);
        }
      } catch {}
    }

    await this.memoryRepo.deleteTimelinePost(postId);
    this.reactorIds.delete(postId);
    this.notifyChanges();
  }

  async getAlbums(): Promise<Album[]> {
    return this.memoryRepo.getAlbums();
  }

  async createAlbum(
    title: string,
    description?: string,
    coverMediaUri?: string
  ): Promise<Album> {
    const user = await this.userRepo.getCurrentUser();
    const cleanCover = coverMediaUri ? this.normalizeMediaUri(coverMediaUri).uri : undefined;

    const album = new Album({
      id: generateSecureId('alb'),
      title: title.trim(),
      description: description?.trim(),
      coverMediaUri: cleanCover,
      mediaCount: 0,
      creatorUserId: user?.id || 'anon',
      createdAt: Date.now(),
    });

    await this.memoryRepo.saveAlbum(album);
    this.notifyChanges();
    return album;
  }

  async deleteAlbum(albumId: UUID): Promise<void> {
    // Delete all orphaned timeline posts in this album
    try {
      const allPosts = await this.memoryRepo.getTimelinePosts();
      const albumPosts = allPosts.filter(p => p.albumId === albumId);
      for (const p of albumPosts) {
        await this.memoryRepo.deleteTimelinePost(p.id);
        this.reactorIds.delete(p.id);
      }
    } catch (err) {
      console.warn('[MemoriesService] Error cleaning up album posts on delete:', err);
    }

    await this.memoryRepo.deleteAlbum(albumId);
    this.notifyChanges();
  }
}
