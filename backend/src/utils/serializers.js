import { buildPinMediaUrls, buildUserMediaUrl } from '../services/media.service.js';

export const toIsoUtc = (value) => {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const str = String(value);
  if (str.endsWith('Z')) return new Date(str).toISOString();
  return new Date(`${str.replace(' ', 'T')}Z`).toISOString();
};

export const toMysqlUtc = (date) =>
  (date instanceof Date ? date : new Date(date))
    .toISOString()
    .slice(0, 23)
    .replace('T', ' ');

export const serializePublicUser = (row, publicBaseUrl) => ({
  id: row.id,
  username: row.username,
  displayName: row.display_name,
  bio: row.bio || '',
  avatarUrl: buildUserMediaUrl(
    publicBaseUrl,
    row.avatar_key,
    'small',
    row.avatar_revision || null
  ),
  coverUrl: buildUserMediaUrl(
    publicBaseUrl,
    row.cover_key,
    'medium',
    row.cover_revision || null
  ),
});

export const serializeOwnUser = (row, publicBaseUrl) => ({
  ...serializePublicUser(row, publicBaseUrl),
  email: row.email,
  creatorStatus: row.creator_status || 'none',
  creatorEnrolledAt: toIsoUtc(row.creator_enrolled_at),
});

export const serializePin = (
  row,
  { publicBaseUrl, tags = [], savedBoardIds = [], includeDetail = true }
) => {
  const revision = row.image_revision || null;
  const images = row.image_id
    ? [
        {
          id: row.image_id,
          revision: revision || '1',
          ...buildPinMediaUrls(publicBaseUrl, row.image_id, revision),
          tinyPreview: row.image_tiny_data_uri || null,
          width: Number(row.image_width),
          height: Number(row.image_height),
          position: Number(row.image_position || 0),
        },
      ]
    : [];

  const base = {
    id: row.id,
    title: row.title,
    creator: {
      id: row.creator_id,
      username: row.creator_username,
      displayName: row.creator_display_name,
      avatarUrl: buildUserMediaUrl(
        publicBaseUrl,
        row.creator_avatar_key,
        'small',
        row.creator_avatar_revision || null
      ),
    },
    category: {
      id: row.category_id,
      name: row.category_name,
      slug: row.category_slug,
    },
    images,
    likeCount: Number(row.like_count || 0),
    liked: Boolean(row.liked),
    savedBoardIds,
    allowDownload: Boolean(row.allow_download),
    rewardEligible: Boolean(row.reward_eligible),
    publishedAt: toIsoUtc(row.published_at),
  };

  if (includeDetail) {
    base.description = row.description || '';
    base.tags = tags;
  }

  return base;
};

export const serializeBoard = (row, { publicBaseUrl, coverMediaItems = [] }) => ({
  id: row.id,
  ownerId: row.owner_id,
  title: row.title,
  description: row.description || '',
  isPrivate: Boolean(row.is_private),
  pinCount: Number(row.pin_count || 0),
  coverUrls: coverMediaItems.map(
    (item) => buildPinMediaUrls(publicBaseUrl, item.id, item.revision).thumbnailUrl
  ),
  smallCoverUrls: coverMediaItems.map(
    (item) => buildPinMediaUrls(publicBaseUrl, item.id, item.revision).smallUrl
  ),
  updatedAt: toIsoUtc(row.updated_at),
});
