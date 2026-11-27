import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  FlatList,
  TextInput,
  StyleSheet,
  Alert,
  Modal,
  ScrollView,
  Image,
  KeyboardAvoidingView,
  Platform,
  NativeModules,
  Share,
} from 'react-native';
import { useApp } from '../../app/AppProvider';
import { TimelinePost, Album, MemoryComment } from '@familyvault/domain';

type MemoryTab = 'TIMELINE' | 'ALBUMS';
type FilterType = 'ALL' | 'PHOTOS' | 'VIDEOS' | 'MY_POSTS';

interface PhotoPreset {
  id: string;
  label: string;
  emoji: string;
  gradientColor: string;
}

const PHOTO_PRESETS: PhotoPreset[] = [
  { id: 'vacation', label: 'Beach Trip', emoji: '🏖️', gradientColor: '#0284C7' },
  { id: 'birthday', label: 'Birthday Party', emoji: '🎂', gradientColor: '#E11D48' },
  { id: 'gathering', label: 'Family Feast', emoji: '🍲', gradientColor: '#D97706' },
  { id: 'home', label: 'Cozy Home', emoji: '🏡', gradientColor: '#16A34A' },
  { id: 'roadtrip', label: 'Road Trip', emoji: '🚗', gradientColor: '#7C3AED' },
  { id: 'baby', label: 'Milestone', emoji: '👶', gradientColor: '#EC4899' },
  { id: 'festival', label: 'Family Eid/Puja', emoji: '✨', gradientColor: '#8B5CF6' },
  { id: 'nature', label: 'Park & Nature', emoji: '🌳', gradientColor: '#059669' },
];

const REACTION_EMOJIS = ['❤️', '👏', '🎉', '🥰', '😂', '🔥'];

export const MemoriesScreen: React.FC = () => {
  const { services, colors, lang, t } = useApp();
  const [activeTab, setActiveTab] = useState<MemoryTab>('TIMELINE');
  const [posts, setPosts] = useState<TimelinePost[]>([]);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string>('');
  const [currentUserNickname, setCurrentUserNickname] = useState<string>('');
  const [usersMap, setUsersMap] = useState<Record<string, string>>({});

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<FilterType>('ALL');
  const [isSortAsc, setIsSortAsc] = useState(false);

  // Create / Edit Post Modal
  const [isPostModalVisible, setIsPostModalVisible] = useState(false);
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [postCaption, setPostCaption] = useState('');
  const [selectedMediaUris, setSelectedMediaUris] = useState<string[]>([]);
  const [selectedPreset, setSelectedPreset] = useState<PhotoPreset | null>(null);
  const [targetAlbumId, setTargetAlbumId] = useState<string | null>(null);

  // Album Modal State
  const [isAlbumModalVisible, setIsAlbumModalVisible] = useState(false);
  const [newAlbumTitle, setNewAlbumTitle] = useState('');
  const [newAlbumDesc, setNewAlbumDesc] = useState('');

  // Selected Album View State
  const [selectedAlbum, setSelectedAlbum] = useState<Album | null>(null);
  const [albumPosts, setAlbumPosts] = useState<TimelinePost[]>([]);
  const [albumViewMode, setAlbumViewMode] = useState<'FEED' | 'GRID'>('FEED');

  // Full-Screen Lightbox Image Viewer Modal
  const [lightboxVisible, setLightboxVisible] = useState(false);
  const [lightboxImages, setLightboxImages] = useState<string[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [lightboxCaption, setLightboxCaption] = useState('');
  const [lightboxAuthor, setLightboxAuthor] = useState('');

  // Comments Sheet Modal
  const [commentsModalVisible, setCommentsModalVisible] = useState(false);
  const [activeCommentPost, setActiveCommentPost] = useState<TimelinePost | null>(null);
  const [commentInput, setCommentInput] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [p, a, currUser] = await Promise.all([
        services.memories.getTimelinePosts(),
        services.memories.getAlbums(),
        services.userRepo.getCurrentUser(),
      ]);
      setPosts(p || []);
      setAlbums(a || []);

      if (currUser) {
        setCurrentUserId(currUser.id);
        const myName = currUser.familyNickname || currUser.fullName || 'You';
        setCurrentUserNickname(myName);
        const map: Record<string, string> = {
          [currUser.id]: myName,
        };
        try {
          const members = await (services.familyRepo as any)?.getFamilyMembers?.();
          if (members && Array.isArray(members)) {
            members.forEach((m: any) => {
              const uId = m.id || m.userId;
              if (uId) {
                map[uId] = m.familyNickname || m.fullName || 'Family Member';
              }
            });
          }
        } catch {}
        setUsersMap(map);
      }

      if (selectedAlbum) {
        const ap = await services.memories.getPostsByAlbum(selectedAlbum.id);
        setAlbumPosts(ap || []);
      }
    } catch (e: any) {
      console.warn('Error loading memories:', e?.message || e);
    }
  }, [services.memories, services.userRepo, services.familyRepo, selectedAlbum?.id]);

  useEffect(() => {
    loadData();
    const unsub = services.memories.addChangeListener(loadData);
    return () => unsub();
  }, [loadData]);

  // Filtered & Searched Timeline Posts
  const filteredPosts = useMemo(() => {
    return posts
      .filter(post => {
        // Search text
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchCaption = post.caption.toLowerCase().includes(q);
          const author = (usersMap[post.authorUserId] || '').toLowerCase();
          const matchAuthor = author.includes(q);
          if (!matchCaption && !matchAuthor) return false;
        }

        // Filter Type
        if (filterType === 'MY_POSTS') {
          return post.authorUserId === currentUserId;
        }
        if (filterType === 'PHOTOS') {
          const hasPhoto = post.mediaUris.some(
            u => u.startsWith('file://') || u.startsWith('content://') || u.startsWith('http')
          );
          return hasPhoto;
        }
        if (filterType === 'VIDEOS') {
          return post.mediaUris.some(u => u.includes('.mp4') || u.includes('.mov') || u.includes('video'));
        }
        return true;
      })
      .sort((a, b) => (isSortAsc ? a.createdAt - b.createdAt : b.createdAt - a.createdAt));
  }, [posts, searchQuery, filterType, isSortAsc, usersMap, currentUserId]);

  const handleOpenAlbum = async (album: Album) => {
    setSelectedAlbum(album);
    try {
      const ap = await services.memories.getPostsByAlbum(album.id);
      setAlbumPosts(ap || []);
    } catch (e: any) {
      console.warn('Could not open album:', e?.message || e);
    }
  };

  const handlePickFromGallery = async () => {
    try {
      if (NativeModules.NativeStorageModule?.pickImage) {
        const res = await NativeModules.NativeStorageModule.pickImage();
        if (res?.uri) {
          setSelectedMediaUris(prev => [...prev, res.uri]);
          setSelectedPreset(null);
          return;
        }
      }
    } catch (err: any) {
      if (err?.message !== 'CANCELLED') {
        Alert.alert('Image Picker Error', err?.message || 'Could not select photo');
      }
    }
  };

  const handlePickVideo = async () => {
    try {
      if (NativeModules.NativeStorageModule?.pickVideo) {
        const res = await NativeModules.NativeStorageModule.pickVideo();
        if (res?.uri) {
          setSelectedMediaUris(prev => [...prev, res.uri]);
          setSelectedPreset(null);
          return;
        }
      }
    } catch (err: any) {
      if (err?.message !== 'CANCELLED') {
        Alert.alert('Video Picker Error', err?.message || 'Could not select video');
      }
    }
  };

  const handleOpenCreatePost = (albumId?: string) => {
    setEditingPostId(null);
    setPostCaption('');
    setSelectedMediaUris([]);
    setSelectedPreset(null);
    setTargetAlbumId(albumId || null);
    setIsPostModalVisible(true);
  };

  const handleOpenEditPost = (post: TimelinePost) => {
    setEditingPostId(post.id);
    setPostCaption(post.caption);
    setSelectedMediaUris([...post.mediaUris]);
    setSelectedPreset(null);
    setTargetAlbumId(post.albumId || null);
    setIsPostModalVisible(true);
  };

  const handleSavePost = async () => {
    if (!postCaption.trim() && selectedMediaUris.length === 0 && !selectedPreset) {
      Alert.alert(
        lang === 'bn' ? 'ক্যাপশন বা ছবি দিন' : 'Add Content',
        lang === 'bn' ? 'দয়া করে একটি ক্যাপশন লিখুন অথবা ছবি বাছাই করুন।' : 'Please enter a caption or pick photos for this memory.'
      );
      return;
    }

    try {
      let finalMediaUris = [...selectedMediaUris];
      if (finalMediaUris.length === 0 && selectedPreset) {
        finalMediaUris = [
          `preset://${selectedPreset.id}?emoji=${encodeURIComponent(
            selectedPreset.emoji
          )}&bg=${encodeURIComponent(selectedPreset.gradientColor)}&label=${encodeURIComponent(
            selectedPreset.label
          )}`,
        ];
      }

      if (editingPostId) {
        await services.memories.updateTimelinePost(
          editingPostId,
          postCaption.trim(),
          targetAlbumId || undefined
        );
      } else {
        await services.memories.createTimelinePost(
          postCaption.trim(),
          finalMediaUris,
          targetAlbumId || undefined
        );
      }

      setPostCaption('');
      setSelectedMediaUris([]);
      setSelectedPreset(null);
      setTargetAlbumId(null);
      setEditingPostId(null);
      setIsPostModalVisible(false);
      await loadData();

      Alert.alert(
        lang === 'bn' ? 'স্মৃতি সংরক্ষিত' : 'Memory Saved',
        lang === 'bn'
          ? 'আপনার পারিবারিক টাইমলাইনে পোস্ট যুক্ত হয়েছে।'
          : 'Your family memory has been saved and shared.'
      );
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to save memory');
    }
  };

  const handleReaction = async (postId: string, emoji: string) => {
    try {
      await services.memories.reactToPost(postId, emoji, currentUserId);
      await loadData();
    } catch (e: any) {
      console.warn('Reaction error:', e?.message || e);
    }
  };

  const handleDeletePost = (post: TimelinePost) => {
    if (post.authorUserId && currentUserId && post.authorUserId !== currentUserId) {
      Alert.alert(
        'Cannot Delete',
        lang === 'bn' ? 'আপনি শুধু আপনার নিজের পোস্ট মুছতে পারবেন।' : 'You can only delete your own memories.'
      );
      return;
    }

    Alert.alert(
      t.common.delete,
      lang === 'bn'
        ? 'আপনি কি এই স্মৃতিটি মুছে ফেলতে চান?'
        : 'Are you sure you want to delete this memory?',
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: t.common.delete,
          style: 'destructive',
          onPress: async () => {
            try {
              await services.memories.deleteTimelinePost(post.id);
              await loadData();
            } catch (err: any) {
              Alert.alert('Delete Error', err?.message || 'Could not delete memory');
            }
          },
        },
      ]
    );
  };

  const handleCreateAlbum = async () => {
    if (!newAlbumTitle.trim()) {
      Alert.alert(
        lang === 'bn' ? 'শিরোনাম দিন' : 'Enter Title',
        lang === 'bn' ? 'অ্যালবামের নাম লিখুন।' : 'Please enter an album title.'
      );
      return;
    }
    try {
      await services.memories.createAlbum(
        newAlbumTitle.trim(),
        newAlbumDesc.trim() || undefined
      );
      setNewAlbumTitle('');
      setNewAlbumDesc('');
      setIsAlbumModalVisible(false);
      await loadData();
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to create album');
    }
  };

  const handleDeleteAlbum = (albumId: string) => {
    Alert.alert(
      t.common.delete,
      lang === 'bn' ? 'অ্যালবামটি মুছতে চান?' : 'Delete this album?',
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: t.common.delete,
          style: 'destructive',
          onPress: async () => {
            try {
              if (selectedAlbum?.id === albumId) {
                setSelectedAlbum(null);
              }
              await services.memories.deleteAlbum(albumId);
              await loadData();
            } catch (err: any) {
              Alert.alert('Delete Error', err?.message || 'Could not delete album');
            }
          },
        },
      ]
    );
  };

  const handleOpenLightbox = (images: readonly string[], initialIndex: number, caption: string, author: string) => {
    setLightboxImages([...images]);
    setLightboxIndex(initialIndex);
    setLightboxCaption(caption);
    setLightboxAuthor(author);
    setLightboxVisible(true);
  };

  const handleShareMedia = async (uri: string, title?: string) => {
    if (!uri) return;
    try {
      if (NativeModules.NativeStorageModule?.openFile) {
        NativeModules.NativeStorageModule.openFile(uri, 'image/*').catch(() => {
          Share.share({ url: uri, title: title || 'Family Memory', message: title || 'Family Memory' });
        });
      } else {
        Share.share({ url: uri, title: title || 'Family Memory', message: title || 'Family Memory' });
      }
    } catch {
      Share.share({ url: uri, title: title || 'Family Memory', message: title || 'Family Memory' });
    }
  };

  const handleOpenComments = (post: TimelinePost) => {
    setActiveCommentPost(post);
    setCommentInput('');
    setCommentsModalVisible(true);
  };

  const handleAddComment = async () => {
    if (!activeCommentPost || !commentInput.trim()) return;
    try {
      if (typeof (services.memories as any)?.addCommentToPost === 'function') {
        const updatedPost = await services.memories.addCommentToPost(
          activeCommentPost.id,
          commentInput.trim(),
          currentUserNickname
        );
        setActiveCommentPost(updatedPost);
      }
      setCommentInput('');
      await loadData();
    } catch (err: any) {
      Alert.alert('Comment Error', err?.message || 'Could not post comment');
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!activeCommentPost) return;
    try {
      if (typeof (services.memories as any)?.deleteCommentFromPost === 'function') {
        const updatedPost = await services.memories.deleteCommentFromPost(
          activeCommentPost.id,
          commentId
        );
        setActiveCommentPost(updatedPost);
      }
      await loadData();
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Could not delete comment');
    }
  };

  // Render a Single Timeline Post
  const renderPostItem = useCallback(
    ({ item }: { item: TimelinePost }) => {
      const mediaList = item.mediaUris || [];
      const counts = item.reactionCounts || {};
      const authorDisplayName =
        usersMap[item.authorUserId] || (item.authorUserId === currentUserId ? 'You' : 'Family Member');
      const avatarInitials = (authorDisplayName || 'FM').slice(0, 2).toUpperCase();
      const isMyPost = item.authorUserId === currentUserId;
      const albumObj = item.albumId ? albums.find(a => a.id === item.albumId) : null;
      const commentsList = (item as any).comments || [];

      return (
        <View style={[styles.postCard, { backgroundColor: colors.surface }]}>
          {/* Post Header */}
          <View style={styles.postHeader}>
            <View style={styles.authorRow}>
              <View style={[styles.avatar, { backgroundColor: colors.primary }]}>
                <Text style={[styles.avatarText, { color: colors.onPrimary }]}>{avatarInitials}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={[styles.authorName, { color: colors.onSurface }]}>{authorDisplayName}</Text>
                  {isMyPost ? (
                    <Text style={[styles.youBadge, { backgroundColor: colors.primaryContainer, color: colors.primary }]}>
                      You
                    </Text>
                  ) : null}
                  {albumObj ? (
                    <Text style={[styles.albumBadge, { backgroundColor: colors.surfaceVariant, color: colors.outline }]}>
                      📁 {albumObj.title}
                    </Text>
                  ) : null}
                </View>
                <Text style={[styles.postDate, { color: colors.outline }]}>
                  {new Date(item.createdAt).toLocaleDateString([], {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </Text>
              </View>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              {isMyPost ? (
                <TouchableOpacity onPress={() => handleOpenEditPost(item)} style={styles.iconActionBtn}>
                  <Text style={styles.iconActionText}>✏️</Text>
                </TouchableOpacity>
              ) : null}
              {isMyPost ? (
                <TouchableOpacity onPress={() => handleDeletePost(item)} style={styles.iconActionBtn}>
                  <Text style={styles.iconActionText}>🗑️</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>

          {/* Media View: Multi-Photo Carousel / Single Image / Themed Banner */}
          {mediaList.length === 1 && mediaList[0] && !mediaList[0].startsWith('preset://') ? (
            <TouchableOpacity
              activeOpacity={0.9}
              onPress={() => handleOpenLightbox(mediaList, 0, item.caption, authorDisplayName)}
            >
              <Image source={{ uri: mediaList[0] }} style={styles.postRealImage} resizeMode="cover" />
            </TouchableOpacity>
          ) : mediaList.length > 1 ? (
            <View style={styles.multiPhotoContainer}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} pagingEnabled style={{ borderRadius: 12 }}>
                {mediaList.map((uri, idx) => (
                  <TouchableOpacity
                    key={uri + idx}
                    activeOpacity={0.9}
                    onPress={() => handleOpenLightbox(mediaList, idx, item.caption, authorDisplayName)}
                    style={{ width: 320, marginRight: 8 }}
                  >
                    <Image source={{ uri }} style={styles.postMultiImage} resizeMode="cover" />
                    <View style={styles.photoCountBadge}>
                      <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>
                        {idx + 1} / {mediaList.length}
                      </Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          ) : mediaList.length === 1 && mediaList[0] && mediaList[0].startsWith('preset://') ? (
            (() => {
              const uri = mediaList[0] || '';
              let emoji = '📸';
              let bgColor = colors.primary;
              let label = 'Family Photo';
              const matchEmoji = uri ? uri.match(/emoji=([^&]+)/) : null;
              const matchBg = uri ? uri.match(/bg=([^&]+)/) : null;
              const matchLabel = uri ? uri.match(/label=([^&]+)/) : null;
              if (matchEmoji && matchEmoji[1]) emoji = decodeURIComponent(matchEmoji[1]);
              if (matchBg && matchBg[1]) bgColor = decodeURIComponent(matchBg[1]);
              if (matchLabel && matchLabel[1]) label = decodeURIComponent(matchLabel[1]);

              return (
                <View style={[styles.mediaBanner, { backgroundColor: bgColor }]}>
                  <Text style={styles.mediaEmoji}>{emoji}</Text>
                  <Text style={styles.mediaLabel}>{label}</Text>
                </View>
              );
            })()
          ) : null}

          {/* Caption */}
          {item.caption ? (
            <Text style={[styles.captionText, { color: colors.onSurface }]} selectable>
              {item.caption}
            </Text>
          ) : null}

          {/* Interactive Reactions Bar */}
          <View style={styles.reactionBar}>
            {REACTION_EMOJIS.map(emoji => {
              const count = counts[emoji] || 0;
              const hasReacted =
                typeof (services.memories as any)?.hasUserReacted === 'function'
                  ? services.memories.hasUserReacted(item.id, emoji, currentUserId)
                  : false;

              return (
                <TouchableOpacity
                  key={emoji}
                  style={[
                    styles.reactChip,
                    { backgroundColor: hasReacted ? colors.primaryContainer : colors.surfaceVariant },
                    hasReacted ? { borderColor: colors.primary, borderWidth: 1 } : null,
                  ]}
                  onPress={() => handleReaction(item.id, emoji)}
                >
                  <Text style={styles.reactEmoji}>{emoji}</Text>
                  {count > 0 ? (
                    <Text
                      style={[
                        styles.reactCount,
                        { color: hasReacted ? colors.primary : colors.onSurface },
                      ]}
                    >
                      {count}
                    </Text>
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Comment & Share Action Row */}
          <View style={styles.cardFooterActions}>
            <TouchableOpacity
              style={[styles.footerActionBtn, { backgroundColor: colors.surfaceVariant }]}
              onPress={() => handleOpenComments(item)}
            >
              <Text style={[styles.footerActionText, { color: colors.onSurface }]}>
                💬 {item.commentCount > 0 ? `${item.commentCount} Comments` : (lang === 'bn' ? 'মন্তব্য করুন' : 'Comment')}
              </Text>
            </TouchableOpacity>

            {mediaList.length > 0 && mediaList[0] && !mediaList[0].startsWith('preset://') ? (
              <TouchableOpacity
                style={[styles.footerActionBtn, { backgroundColor: colors.surfaceVariant }]}
                onPress={() => mediaList[0] && handleShareMedia(mediaList[0], item.caption)}
              >
                <Text style={[styles.footerActionText, { color: colors.onSurface }]}>
                  📤 {lang === 'bn' ? 'শেয়ার' : 'Share'}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Inline Comment Preview (Top 2 recent comments) */}
          {commentsList.length > 0 ? (
            <View style={[styles.inlineCommentsBox, { backgroundColor: colors.surfaceVariant }]}>
              {commentsList.slice(-2).map((c: MemoryComment) => (
                <View key={c.id} style={styles.inlineCommentRow}>
                  <Text style={[styles.inlineCommentAuthor, { color: colors.primary }]}>
                    {c.authorName}:{' '}
                  </Text>
                  <Text style={[styles.inlineCommentText, { color: colors.onSurface }]} numberOfLines={2}>
                    {c.text}
                  </Text>
                </View>
              ))}
              {commentsList.length > 2 ? (
                <TouchableOpacity onPress={() => handleOpenComments(item)} style={{ marginTop: 2 }}>
                  <Text style={{ fontSize: 11, color: colors.outline, fontWeight: '700' }}>
                    View all {commentsList.length} comments...
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}
        </View>
      );
    },
    [colors, currentUserId, usersMap, albums, services.memories, lang]
  );

  return (
    <View style={[styles.container, { backgroundColor: 'transparent' }]}>
      {/* Top Bar with Tab Switcher & Actions */}
      <View style={[styles.topBar, { backgroundColor: colors.surface }]}>
        <View style={styles.tabButtons}>
          <TouchableOpacity
            style={[
              styles.tabButton,
              activeTab === 'TIMELINE' ? { borderBottomColor: colors.primary, borderBottomWidth: 3 } : null,
            ]}
            onPress={() => setActiveTab('TIMELINE')}
          >
            <Text
              style={[
                styles.tabButtonText,
                { color: activeTab === 'TIMELINE' ? colors.primary : colors.outline },
              ]}
            >
              📸 {lang === 'bn' ? 'টাইমলাইন' : 'Timeline'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.tabButton,
              activeTab === 'ALBUMS' ? { borderBottomColor: colors.primary, borderBottomWidth: 3 } : null,
            ]}
            onPress={() => setActiveTab('ALBUMS')}
          >
            <Text
              style={[
                styles.tabButtonText,
                { color: activeTab === 'ALBUMS' ? colors.primary : colors.outline },
              ]}
            >
              📁 {lang === 'bn' ? 'অ্যালবামসমূহ' : 'Albums'}
            </Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={[styles.addBtn, { backgroundColor: colors.primary }]}
          onPress={() => {
            if (activeTab === 'TIMELINE') {
              handleOpenCreatePost();
            } else {
              setIsAlbumModalVisible(true);
            }
          }}
        >
          <Text style={[styles.addBtnText, { color: colors.onPrimary }]}>
            + {activeTab === 'TIMELINE' ? (lang === 'bn' ? 'স্মৃতি যোগ' : 'Memory') : (lang === 'bn' ? 'অ্যালবাম' : 'Album')}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Search & Filter Bar (Active on Timeline) */}
      {activeTab === 'TIMELINE' ? (
        <View style={[styles.searchFilterContainer, { backgroundColor: colors.surface }]}>
          <View
            style={[
              styles.searchBar,
              { backgroundColor: colors.surfaceVariant, borderColor: colors.outline, borderWidth: 1 },
            ]}
          >
            <Text style={styles.searchIcon}>🔍</Text>
            <TextInput
              style={[styles.searchInput, { color: colors.onSurface }]}
              placeholder={lang === 'bn' ? 'স্মৃতি বা ছবি খুঁজুন...' : 'Search memories or family members...'}
              placeholderTextColor={colors.outline}
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
            {searchQuery ? (
              <TouchableOpacity onPress={() => setSearchQuery('')} style={styles.clearSearchBtn}>
                <Text style={{ color: colors.outline, fontWeight: '700' }}>✕</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Filter Chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.filterScroll}
            contentContainerStyle={styles.filterScrollContent}
          >
            {[
              { id: 'ALL' as FilterType, label: lang === 'bn' ? 'সব' : 'All', icon: '🌟' },
              { id: 'PHOTOS' as FilterType, label: lang === 'bn' ? 'ছবি' : 'Photos', icon: '📷' },
              { id: 'VIDEOS' as FilterType, label: lang === 'bn' ? 'ভিডিও' : 'Videos', icon: '🎥' },
              { id: 'MY_POSTS' as FilterType, label: lang === 'bn' ? 'আমার পোস্ট' : 'My Posts', icon: '👤' },
            ].map(f => (
              <TouchableOpacity
                key={f.id}
                style={[
                  styles.filterChip,
                  filterType === f.id
                    ? { backgroundColor: colors.primary }
                    : { backgroundColor: colors.surfaceVariant },
                ]}
                onPress={() => setFilterType(f.id)}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    filterType === f.id
                      ? { color: colors.onPrimary, fontWeight: 'bold' }
                      : { color: colors.onSurface },
                  ]}
                >
                  {f.icon} {f.label}
                </Text>
              </TouchableOpacity>
            ))}

            <TouchableOpacity
              style={[styles.sortBtn, { backgroundColor: colors.surfaceVariant }]}
              onPress={() => setIsSortAsc(!isSortAsc)}
            >
              <Text style={[styles.sortBtnText, { color: colors.onSurface }]}>
                {isSortAsc ? '⬆️ Oldest' : '⬇️ Newest'}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      ) : null}

      {/* Content Area */}
      {activeTab === 'TIMELINE' ? (
        filteredPosts.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyIcon}>📸</Text>
            <Text style={[styles.emptyTitle, { color: colors.onSurface }]}>
              {searchQuery
                ? (lang === 'bn' ? 'কোনো স্মৃতি পাওয়া যায়নি' : 'No matching memories found')
                : (lang === 'bn' ? 'কোনো স্মৃতি যোগ করা হয়নি' : 'No Family Memories Yet')}
            </Text>
            <Text style={[styles.emptySubtitle, { color: colors.outline }]}>
              {searchQuery
                ? (lang === 'bn' ? 'অন্য কোনো কি-ওয়ার্ড দিয়ে খুঁজুন।' : 'Try searching with another keyword.')
                : (lang === 'bn'
                  ? 'পারিবারিক স্মরণীয় মুহূর্ত, ভ্রমণ এবং আনন্দদায়ক ছবি যোগ করতে নিচের বোতামে চাপুন।'
                  : 'Capture and share precious family milestones, vacations, and joyful memories.')}
            </Text>
            <TouchableOpacity
              style={[styles.primaryActionBtn, { backgroundColor: colors.primary }]}
              onPress={() => handleOpenCreatePost()}
            >
              <Text style={[styles.primaryActionText, { color: colors.onPrimary }]}>
                + {lang === 'bn' ? 'প্রথম স্মৃতি পোস্ট করুন' : 'Post First Memory'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            key="memories-timeline-feed"
            data={filteredPosts}
            keyExtractor={item => item.id}
            renderItem={renderPostItem}
            contentContainerStyle={styles.listPadding}
            showsVerticalScrollIndicator={false}
          />
        )
      ) : /* Albums Tab */
      albums.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyIcon}>🗂️</Text>
          <Text style={[styles.emptyTitle, { color: colors.onSurface }]}>
            {lang === 'bn' ? 'কোনো অ্যালবাম তৈরি করা হয়নি' : 'No Albums Created Yet'}
          </Text>
          <Text style={[styles.emptySubtitle, { color: colors.outline }]}>
            {lang === 'bn'
              ? 'পারিবারিক ইভেন্ট ও ভ্রমণের ছবি সাজিয়ে রাখতে অ্যালবাম তৈরি করুন।'
              : 'Create shared photo albums for trips, events, and milestones.'}
          </Text>
          <TouchableOpacity
            style={[styles.primaryActionBtn, { backgroundColor: colors.primary }]}
            onPress={() => setIsAlbumModalVisible(true)}
          >
            <Text style={[styles.primaryActionText, { color: colors.onPrimary }]}>
              + {lang === 'bn' ? 'নতুন অ্যালবাম তৈরি করুন' : 'Create New Album'}
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          key="memories-albums-grid-2"
          data={albums}
          keyExtractor={item => item.id}
          numColumns={2}
          contentContainerStyle={styles.listPadding}
          showsVerticalScrollIndicator={false}
          renderItem={({ item }) => {
            const hasCover = item.coverMediaUri && !item.coverMediaUri.startsWith('preset://');

            return (
              <TouchableOpacity
                style={[styles.albumCard, { backgroundColor: colors.surface }]}
                onPress={() => handleOpenAlbum(item)}
              >
                {hasCover ? (
                  <Image source={{ uri: item.coverMediaUri }} style={styles.albumCoverImage} resizeMode="cover" />
                ) : (
                  <View style={[styles.albumCover, { backgroundColor: colors.surfaceVariant }]}>
                    <Text style={styles.albumCoverIcon}>🖼️</Text>
                  </View>
                )}

                <View style={styles.albumInfo}>
                  <Text style={[styles.albumTitle, { color: colors.onSurface }]} numberOfLines={1}>
                    {item.title}
                  </Text>
                  {item.description ? (
                    <Text style={[styles.albumDesc, { color: colors.outline }]} numberOfLines={1}>
                      {item.description}
                    </Text>
                  ) : null}
                  <View style={styles.albumFooter}>
                    <Text style={[styles.albumCount, { color: colors.outline }]}>
                      {item.mediaCount} {item.mediaCount === 1 ? 'memory' : 'memories'}
                    </Text>
                    <TouchableOpacity
                      onPress={e => {
                        e.stopPropagation();
                        handleDeleteAlbum(item.id);
                      }}
                      style={{ padding: 4 }}
                    >
                      <Text style={styles.deleteAlbumIcon}>🗑️</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}

      {/* Selected Album Details Modal */}
      <Modal visible={!!selectedAlbum} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.surface, maxHeight: '90%' }]}>
            <View style={styles.albumModalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.modalTitle, { color: colors.onSurface, marginBottom: 2 }]}>
                  📁 {selectedAlbum?.title}
                </Text>
                <Text style={[styles.albumDesc, { color: colors.outline }]}>
                  {selectedAlbum?.description || 'Family Album'} • {albumPosts.length} photos
                </Text>
              </View>

              <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                <TouchableOpacity
                  style={[styles.viewModeBtn, { backgroundColor: colors.surfaceVariant }]}
                  onPress={() => setAlbumViewMode(albumViewMode === 'FEED' ? 'GRID' : 'FEED')}
                >
                  <Text style={{ fontSize: 13 }}>{albumViewMode === 'FEED' ? '🔲 Grid' : '📜 Feed'}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.addBtn, { backgroundColor: colors.primary, paddingHorizontal: 10 }]}
                  onPress={() => handleOpenCreatePost(selectedAlbum?.id)}
                >
                  <Text style={[styles.addBtnText, { color: colors.onPrimary }]}>+ Add</Text>
                </TouchableOpacity>
              </View>
            </View>

            {albumPosts.length === 0 ? (
              <View style={{ paddingVertical: 36, alignItems: 'center' }}>
                <Text style={{ fontSize: 44, marginBottom: 8 }}>📸</Text>
                <Text style={{ color: colors.outline, fontSize: 13 }}>No memories in this album yet.</Text>
                <TouchableOpacity
                  style={[styles.primaryActionBtn, { backgroundColor: colors.primary, marginTop: 14 }]}
                  onPress={() => handleOpenCreatePost(selectedAlbum?.id)}
                >
                  <Text style={[styles.primaryActionText, { color: colors.onPrimary }]}>+ Add First Memory</Text>
                </TouchableOpacity>
              </View>
            ) : albumViewMode === 'GRID' ? (
              <FlatList
                key="album-modal-grid-3"
                data={albumPosts}
                keyExtractor={item => item.id}
                numColumns={3}
                style={{ marginTop: 10 }}
                renderItem={({ item }) => {
                  const media = item.mediaUris?.[0];
                  if (!media || media.startsWith('preset://')) {
                    return (
                      <TouchableOpacity
                        style={[styles.gridPhotoThumb, { backgroundColor: colors.surfaceVariant }]}
                        onPress={() => handleOpenLightbox([media || ''], 0, item.caption, usersMap[item.authorUserId] || 'Family')}
                      >
                        <Text style={{ fontSize: 24 }}>📸</Text>
                      </TouchableOpacity>
                    );
                  }
                  return (
                    <TouchableOpacity
                      onPress={() => handleOpenLightbox(item.mediaUris, 0, item.caption, usersMap[item.authorUserId] || 'Family')}
                    >
                      <Image source={{ uri: media }} style={styles.gridPhotoThumb} resizeMode="cover" />
                    </TouchableOpacity>
                  );
                }}
              />
            ) : (
              <FlatList
                key="album-modal-feed-1"
                data={albumPosts}
                keyExtractor={item => item.id}
                renderItem={renderPostItem}
                style={{ marginTop: 10 }}
                showsVerticalScrollIndicator={false}
              />
            )}

            <View style={styles.modalActionRow}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setSelectedAlbum(null)}
              >
                <Text style={[styles.cancelBtnText, { color: colors.outline }]}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Post Modal (Create & Edit) */}
      <Modal visible={isPostModalVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={[styles.modalContent, { backgroundColor: colors.surface }]}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={[styles.modalTitle, { color: colors.onSurface }]}>
              {editingPostId
                ? (lang === 'bn' ? 'স্মৃতি সম্পাদনা করুন' : 'Edit Family Memory')
                : (lang === 'bn' ? 'নতুন পারিবারিক স্মৃতি পোস্ট করুন' : 'Post Family Memory')}
            </Text>

            <TextInput
              style={[styles.captionInput, { color: colors.onSurface, borderColor: colors.outline }]}
              placeholder={
                lang === 'bn'
                  ? 'এই সুন্দর মুহূর্তের বিবরণ লিখুন...'
                  : 'Write caption for this family moment...'
              }
              placeholderTextColor={colors.outline}
              multiline
              numberOfLines={3}
              value={postCaption}
              onChangeText={setPostCaption}
            />

            {/* Media Attachment Options */}
            <View style={{ gap: 8, marginVertical: 8 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity
                  style={[styles.galleryPickerBtn, { flex: 1, borderColor: colors.primary, backgroundColor: colors.surfaceVariant }]}
                  onPress={handlePickFromGallery}
                >
                  <Text style={[styles.galleryPickerBtnText, { color: colors.primary }]}>
                    📷 {lang === 'bn' ? 'ছবি যুক্ত করুন' : 'Add Photo'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.galleryPickerBtn, { flex: 1, borderColor: colors.outline, backgroundColor: colors.surfaceVariant }]}
                  onPress={handlePickVideo}
                >
                  <Text style={[styles.galleryPickerBtnText, { color: colors.onSurface }]}>
                    🎥 {lang === 'bn' ? 'ভিডিও যুক্ত করুন' : 'Add Video'}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Thumbnails of Attached Media */}
              {selectedMediaUris.length > 0 ? (
                <View style={{ marginTop: 6 }}>
                  <Text style={{ fontSize: 12, color: colors.outline, marginBottom: 4 }}>
                    Attached Media ({selectedMediaUris.length}):
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ gap: 8 }}>
                    {selectedMediaUris.map((uri, idx) => (
                      <View key={uri + idx} style={{ position: 'relative', marginRight: 8 }}>
                        <Image source={{ uri }} style={styles.attachedThumb} resizeMode="cover" />
                        <TouchableOpacity
                          style={styles.removeThumbBtn}
                          onPress={() => setSelectedMediaUris(prev => prev.filter((_, i) => i !== idx))}
                        >
                          <Text style={{ color: '#fff', fontSize: 11, fontWeight: '900' }}>✕</Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                  </ScrollView>
                </View>
              ) : null}
            </View>

            {/* Album Selector */}
            {albums.length > 0 ? (
              <>
                <Text style={[styles.presetHeader, { color: colors.onSurface, marginTop: 4 }]}>
                  Save to Album:
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 38, marginBottom: 8 }}>
                  <TouchableOpacity
                    style={[
                      styles.albumSelectChip,
                      { backgroundColor: colors.surfaceVariant },
                      targetAlbumId === null ? { backgroundColor: colors.primary } : null,
                    ]}
                    onPress={() => setTargetAlbumId(null)}
                  >
                    <Text
                      style={[
                        styles.albumSelectText,
                        { color: colors.onSurface },
                        targetAlbumId === null ? { color: colors.onPrimary, fontWeight: 'bold' } : null,
                      ]}
                    >
                      General Timeline
                    </Text>
                  </TouchableOpacity>
                  {albums.map(alb => (
                    <TouchableOpacity
                      key={alb.id}
                      style={[
                        styles.albumSelectChip,
                        { backgroundColor: colors.surfaceVariant },
                        targetAlbumId === alb.id ? { backgroundColor: colors.primary } : null,
                      ]}
                      onPress={() => setTargetAlbumId(alb.id)}
                    >
                      <Text
                        style={[
                          styles.albumSelectText,
                          { color: colors.onSurface },
                          targetAlbumId === alb.id ? { color: colors.onPrimary, fontWeight: 'bold' } : null,
                        ]}
                      >
                        📁 {alb.title}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </>
            ) : null}

            {/* Themed Presets (Available if no photo is picked) */}
            {selectedMediaUris.length === 0 ? (
              <>
                <Text style={[styles.presetHeader, { color: colors.onSurface }]}>
                  {lang === 'bn' ? 'অথবা স্মৃতির ধরন বাছাই করুন:' : 'Or Select Memory Card Theme:'}
                </Text>

                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.presetScroll}>
                  {PHOTO_PRESETS.map(preset => (
                    <TouchableOpacity
                      key={preset.id}
                      style={[
                        styles.presetChip,
                        { backgroundColor: preset.gradientColor },
                        selectedPreset?.id === preset.id ? styles.selectedPresetChip : null,
                      ]}
                      onPress={() => {
                        setSelectedPreset(preset);
                        setSelectedMediaUris([]);
                      }}
                    >
                      <Text style={styles.presetEmoji}>{preset.emoji}</Text>
                      <Text style={styles.presetLabel}>{preset.label}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </>
            ) : null}

            <View style={styles.modalActionRow}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setIsPostModalVisible(false)}
              >
                <Text style={[styles.cancelBtnText, { color: colors.outline }]}>{t.common.cancel}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.submitBtn, { backgroundColor: colors.primary }]}
                onPress={handleSavePost}
              >
                <Text style={[styles.submitBtnText, { color: colors.onPrimary }]}>
                  {editingPostId
                    ? (lang === 'bn' ? 'সংরক্ষণ করুন' : 'Save Changes')
                    : (lang === 'bn' ? 'পোস্ট করুন' : 'Post Memory')}
                </Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      {/* Album Modal (Create Album) */}
      <Modal visible={isAlbumModalVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.modalContent, { backgroundColor: colors.surface }]}>
            <Text style={[styles.modalTitle, { color: colors.onSurface }]}>
              {lang === 'bn' ? 'নতুন অ্যালবাম তৈরি করুন' : 'Create New Album'}
            </Text>

            <TextInput
              style={[
                styles.captionInput,
                { color: colors.onSurface, borderColor: colors.outline, height: 45 },
              ]}
              placeholder={lang === 'bn' ? 'অ্যালবামের নাম...' : 'Album title (e.g. Summer Vacation)...'}
              placeholderTextColor={colors.outline}
              value={newAlbumTitle}
              onChangeText={setNewAlbumTitle}
            />

            <TextInput
              style={[
                styles.captionInput,
                { color: colors.onSurface, borderColor: colors.outline, height: 65, marginTop: 10 },
              ]}
              placeholder={lang === 'bn' ? 'বিবরণ (ঐচ্ছিক)...' : 'Description (optional)...'}
              placeholderTextColor={colors.outline}
              multiline
              value={newAlbumDesc}
              onChangeText={setNewAlbumDesc}
            />

            <View style={styles.modalActionRow}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setIsAlbumModalVisible(false)}
              >
                <Text style={[styles.cancelBtnText, { color: colors.outline }]}>{t.common.cancel}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.submitBtn, { backgroundColor: colors.primary }]}
                onPress={handleCreateAlbum}
              >
                <Text style={[styles.submitBtnText, { color: colors.onPrimary }]}>
                  {lang === 'bn' ? 'তৈরি করুন' : 'Create Album'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Full-Screen Lightbox Image Viewer Modal */}
      <Modal visible={lightboxVisible} transparent animationType="fade">
        <View style={styles.lightboxOverlay}>
          {/* Top Bar with Counter and Close */}
          <View style={styles.lightboxTopBar}>
            <Text style={styles.lightboxCounter}>
              {lightboxImages.length > 1 ? `${lightboxIndex + 1} / ${lightboxImages.length}` : 'Memory'}
            </Text>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              {lightboxImages[lightboxIndex] && !lightboxImages[lightboxIndex]!.startsWith('preset://') ? (
                <TouchableOpacity
                  onPress={() => {
                    const activeMedia = lightboxImages[lightboxIndex];
                    if (activeMedia) handleShareMedia(activeMedia, lightboxCaption);
                  }}
                  style={styles.lightboxActionBtn}
                >
                  <Text style={{ fontSize: 18 }}>📤</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity onPress={() => setLightboxVisible(false)} style={styles.lightboxActionBtn}>
                <Text style={{ color: '#fff', fontSize: 20, fontWeight: '700' }}>✕</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Image Display */}
          <View style={styles.lightboxImageCenter}>
            {lightboxImages[lightboxIndex] && !lightboxImages[lightboxIndex].startsWith('preset://') ? (
              <Image
                source={{ uri: lightboxImages[lightboxIndex] }}
                style={styles.lightboxImage}
                resizeMode="contain"
              />
            ) : (
              <View style={[styles.mediaBanner, { width: '85%', height: 200, backgroundColor: colors.primary }]}>
                <Text style={{ fontSize: 60 }}>📸</Text>
                <Text style={{ color: '#fff', fontSize: 16, fontWeight: '700', marginTop: 8 }}>
                  Family Milestone
                </Text>
              </View>
            )}

            {/* Prev / Next Arrows for Multi-Photo */}
            {lightboxImages.length > 1 && lightboxIndex > 0 ? (
              <TouchableOpacity
                style={[styles.arrowBtn, styles.arrowLeft]}
                onPress={() => setLightboxIndex(prev => Math.max(0, prev - 1))}
              >
                <Text style={styles.arrowText}>‹</Text>
              </TouchableOpacity>
            ) : null}

            {lightboxImages.length > 1 && lightboxIndex < lightboxImages.length - 1 ? (
              <TouchableOpacity
                style={[styles.arrowBtn, styles.arrowRight]}
                onPress={() => setLightboxIndex(prev => Math.min(lightboxImages.length - 1, prev + 1))}
              >
                <Text style={styles.arrowText}>›</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Bottom Caption Banner */}
          {lightboxCaption ? (
            <View style={styles.lightboxBottomBar}>
              <Text style={styles.lightboxAuthor}>{lightboxAuthor}</Text>
              <Text style={styles.lightboxCaptionText}>{lightboxCaption}</Text>
            </View>
          ) : null}
        </View>
      </Modal>

      {/* Comments Sheet Modal */}
      <Modal visible={commentsModalVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.modalContent, { backgroundColor: colors.surface, maxHeight: '85%' }]}>
            <View style={styles.commentsModalHeader}>
              <Text style={[styles.modalTitle, { color: colors.onSurface, marginBottom: 0 }]}>
                💬 {lang === 'bn' ? 'পারিবারিক মন্তব্য' : 'Family Comments'}
              </Text>
              <TouchableOpacity onPress={() => setCommentsModalVisible(false)} style={{ padding: 4 }}>
                <Text style={{ fontSize: 16, color: colors.outline, fontWeight: '700' }}>✕</Text>
              </TouchableOpacity>
            </View>

            {/* Comments List */}
            {(() => {
              const comments: MemoryComment[] = (activeCommentPost as any)?.comments || [];
              if (comments.length === 0) {
                return (
                  <View style={{ paddingVertical: 36, alignItems: 'center' }}>
                    <Text style={{ fontSize: 36, marginBottom: 6 }}>💬</Text>
                    <Text style={{ color: colors.outline, fontSize: 13 }}>
                      {lang === 'bn' ? 'এখনও কোনো মন্তব্য নেই। প্রথম মন্তব্য করুন!' : 'No comments yet. Be the first to reply!'}
                    </Text>
                  </View>
                );
              }
              return (
                <FlatList
                  data={comments}
                  keyExtractor={c => c.id}
                  style={{ maxHeight: 300, marginVertical: 8 }}
                  renderItem={({ item: c }) => {
                    const isMyComment = c.authorUserId === currentUserId;
                    return (
                      <View style={[styles.commentItemRow, { backgroundColor: colors.surfaceVariant }]}>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Text style={[styles.commentAuthorName, { color: colors.primary }]}>
                              {c.authorName}
                            </Text>
                            <Text style={[styles.commentTime, { color: colors.outline }]}>
                              {new Date(c.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </Text>
                          </View>
                          <Text style={[styles.commentBody, { color: colors.onSurface }]}>{c.text}</Text>
                        </View>
                        {isMyComment ? (
                          <TouchableOpacity onPress={() => handleDeleteComment(c.id)} style={{ padding: 4 }}>
                            <Text style={{ color: colors.error, fontSize: 12 }}>✕</Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    );
                  }}
                />
              );
            })()}

            {/* Comment Input */}
            <View style={styles.commentInputRow}>
              <TextInput
                style={[
                  styles.commentTextInput,
                  { color: colors.onSurface, backgroundColor: colors.surfaceVariant, borderColor: colors.outline },
                ]}
                placeholder={lang === 'bn' ? 'একটি মন্তব্য লিখুন...' : 'Add a family comment...'}
                placeholderTextColor={colors.outline}
                value={commentInput}
                onChangeText={setCommentInput}
              />
              <TouchableOpacity
                style={[styles.commentSendBtn, { backgroundColor: colors.primary }]}
                onPress={handleAddComment}
              >
                <Text style={{ color: colors.onPrimary, fontWeight: '700', fontSize: 13 }}>Send</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    elevation: 2,
  },
  tabButtons: {
    flexDirection: 'row',
    gap: 16,
  },
  tabButton: {
    paddingVertical: 8,
    paddingHorizontal: 4,
    minHeight: 44,
    justifyContent: 'center',
  },
  tabButtonText: {
    fontSize: 14,
    fontWeight: '700',
  },
  addBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    minHeight: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  addBtnText: {
    fontWeight: '700',
    fontSize: 13,
  },
  searchFilterContainer: {
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 4,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 40,
    marginBottom: 8,
  },
  searchIcon: {
    fontSize: 14,
    marginRight: 6,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    paddingVertical: 0,
  },
  clearSearchBtn: {
    padding: 4,
  },
  filterScroll: {
    maxHeight: 40,
    marginBottom: 6,
  },
  filterScrollContent: {
    gap: 6,
    alignItems: 'center',
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    minHeight: 32,
    justifyContent: 'center',
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  sortBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    minHeight: 32,
    justifyContent: 'center',
  },
  sortBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  listPadding: {
    padding: 14,
    paddingBottom: 32,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  emptyIcon: {
    fontSize: 54,
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 18,
  },
  primaryActionBtn: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 10,
    minHeight: 44,
    justifyContent: 'center',
  },
  primaryActionText: {
    fontWeight: '700',
    fontSize: 13,
  },
  postCard: {
    borderRadius: 16,
    borderWidth: 1.5,
    borderTopWidth: 3.5,
    padding: 14,
    marginBottom: 14,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 5,
    elevation: 3,
  },
  postHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 12,
    fontWeight: '800',
  },
  authorName: {
    fontSize: 13,
    fontWeight: '700',
  },
  youBadge: {
    fontSize: 9,
    fontWeight: '800',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  albumBadge: {
    fontSize: 10,
    fontWeight: '600',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
  },
  postDate: {
    fontSize: 11,
  },
  iconActionBtn: {
    padding: 6,
    minHeight: 34,
    minWidth: 34,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconActionText: {
    fontSize: 15,
  },
  mediaBanner: {
    height: 120,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  postRealImage: {
    width: '100%',
    height: 200,
    borderRadius: 10,
    marginBottom: 10,
  },
  multiPhotoContainer: {
    marginBottom: 10,
  },
  postMultiImage: {
    width: '100%',
    height: 200,
    borderRadius: 10,
  },
  photoCountBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  mediaEmoji: {
    fontSize: 40,
    marginBottom: 4,
  },
  mediaLabel: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  captionText: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 10,
  },
  reactionBar: {
    flexDirection: 'row',
    gap: 6,
    flexWrap: 'wrap',
    marginBottom: 10,
  },
  reactChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 12,
    gap: 3,
    minHeight: 30,
  },
  reactEmoji: {
    fontSize: 13,
  },
  reactCount: {
    fontSize: 11,
    fontWeight: '700',
  },
  cardFooterActions: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(150,150,150,0.2)',
  },
  footerActionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    minHeight: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  footerActionText: {
    fontSize: 12,
    fontWeight: '600',
  },
  inlineCommentsBox: {
    marginTop: 8,
    padding: 8,
    borderRadius: 8,
    gap: 4,
  },
  inlineCommentRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  inlineCommentAuthor: {
    fontSize: 12,
    fontWeight: '700',
  },
  inlineCommentText: {
    fontSize: 12,
    flex: 1,
  },
  albumCard: {
    flex: 1,
    margin: 6,
    borderRadius: 14,
    borderWidth: 1.5,
    borderTopWidth: 3,
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  albumCover: {
    height: 100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  albumCoverImage: {
    width: '100%',
    height: 100,
  },
  albumCoverIcon: {
    fontSize: 34,
  },
  albumInfo: {
    padding: 10,
  },
  albumTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 2,
  },
  albumDesc: {
    fontSize: 11,
    marginBottom: 6,
  },
  albumFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  albumCount: {
    fontSize: 11,
  },
  deleteAlbumIcon: {
    fontSize: 14,
  },
  albumModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  viewModeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  gridPhotoThumb: {
    width: '31%',
    height: 90,
    margin: '1%',
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    padding: 16,
  },
  modalContent: {
    borderRadius: 16,
    padding: 18,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 12,
  },
  captionInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  galleryPickerBtn: {
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 40,
  },
  galleryPickerBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  attachedThumb: {
    width: 64,
    height: 64,
    borderRadius: 8,
  },
  removeThumbBtn: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: '#ef4444',
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  albumSelectChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    marginRight: 6,
    minHeight: 30,
    justifyContent: 'center',
  },
  albumSelectText: {
    fontSize: 11,
  },
  presetHeader: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 10,
    marginBottom: 8,
  },
  presetScroll: {
    maxHeight: 74,
    marginBottom: 12,
  },
  presetChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
    minWidth: 80,
    minHeight: 56,
  },
  selectedPresetChip: {
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },
  presetEmoji: {
    fontSize: 22,
    marginBottom: 2,
  },
  presetLabel: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  modalActionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 14,
  },
  cancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 8,
    minHeight: 44,
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontWeight: '700',
  },
  submitBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    minHeight: 44,
    justifyContent: 'center',
  },
  submitBtnText: {
    fontWeight: '700',
  },
  // Lightbox Styles
  lightboxOverlay: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'space-between',
  },
  lightboxTopBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? 20 : 44,
    paddingBottom: 10,
    zIndex: 10,
  },
  lightboxCounter: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  lightboxActionBtn: {
    padding: 6,
  },
  lightboxImageCenter: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  lightboxImage: {
    width: '100%',
    height: '100%',
  },
  arrowBtn: {
    position: 'absolute',
    top: '45%',
    backgroundColor: 'rgba(0,0,0,0.5)',
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
  },
  arrowLeft: {
    left: 12,
  },
  arrowRight: {
    right: 12,
  },
  arrowText: {
    color: '#ffffff',
    fontSize: 28,
    fontWeight: '800',
    lineHeight: 32,
  },
  lightboxBottomBar: {
    padding: 16,
    backgroundColor: 'rgba(0,0,0,0.7)',
  },
  lightboxAuthor: {
    color: '#38bdf8',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 4,
  },
  lightboxCaptionText: {
    color: '#ffffff',
    fontSize: 14,
    lineHeight: 20,
  },
  // Comments Modal Styles
  commentsModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  commentItemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 10,
    borderRadius: 8,
    marginBottom: 6,
    gap: 8,
  },
  commentAuthorName: {
    fontSize: 12,
    fontWeight: '700',
  },
  commentTime: {
    fontSize: 10,
  },
  commentBody: {
    fontSize: 13,
    marginTop: 2,
  },
  commentInputRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    marginTop: 8,
  },
  commentTextInput: {
    flex: 1,
    height: 42,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 13,
  },
  commentSendBtn: {
    height: 42,
    paddingHorizontal: 16,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
