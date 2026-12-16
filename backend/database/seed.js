import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import argon2 from 'argon2';
import sharp from 'sharp';
import { loadConfig } from '../src/config/env.js';
import { createDbPool } from '../src/config/db.js';
import {
  ensureUploadDirs,
  processAndStorePinImage,
  processAndStoreProfileImage,
} from '../src/services/media.service.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..');

const DEMO_PASSWORD = 'FolioDemo123!';

const SEED_USERS = [
  {
    id: 'u_aya',
    email: 'aya@folio.test',
    username: 'aya',
    displayName: 'Aya Nirmala',
    bio: 'Editorial photography, quiet interiors, and ceramic forms.',
    coverAsset: 'assets/profile/coverImage.jpg',
  },
  {
    id: 'u_rio',
    email: 'rio@folio.test',
    username: 'rio',
    displayName: 'Rio Pratama',
    bio: 'Collecting street light, night drives, and visual notes.',
    coverAsset: null,
  },
  {
    id: 'u_sara',
    email: 'sara@folio.test',
    username: 'sara',
    displayName: 'Sara Lind',
    bio: 'Studio studies in shape, shadow, and warm paper tones.',
    coverAsset: null,
  },
];

const SEED_CATEGORIES = [
  { id: 'c_photography', name: 'Photography', slug: 'photography' },
  { id: 'c_art_form', name: 'Art & form', slug: 'art-form' },
  { id: 'c_night', name: 'Night Photography', slug: 'night-photography' },
  { id: 'c_studio', name: 'Studio Objects', slug: 'studio-objects' },
  { id: 'c_everyday', name: 'Everyday Style', slug: 'everyday-style' },
  { id: 'c_architecture', name: 'Architecture', slug: 'architecture' },
];

const UNSPLASH_PINS = [
  {
    id: 'id1',
    mediaId: 'm_id1',
    creatorId: 'u_aya',
    categoryId: 'c_photography',
    title: 'Grey Hour',
    description: 'Window light falls across a sofa and a small potted tree.',
    asset: 'assets/home/home-1.jpg',
    tags: ['interior', 'light', 'minimal'],
    allowDownload: 1,
    hoursAgo: 2,
  },
  {
    id: 'id2',
    mediaId: 'm_id2',
    creatorId: 'u_sara',
    categoryId: 'c_art_form',
    title: 'Realistic Art',
    description: 'Curved metal tubes twist together against a warm orange wall.',
    asset: 'assets/home/home-2.jpg',
    tags: ['sculpture', 'abstract', 'warm'],
    allowDownload: 0,
    hoursAgo: 4,
  },
  {
    id: 'id3',
    mediaId: 'm_id3',
    creatorId: 'u_aya',
    categoryId: 'c_photography',
    title: 'Elegant Vase',
    description: 'Ceramic vases and an orange sit on a softly lit table.',
    asset: 'assets/home/home-3.jpg',
    tags: ['still-life', 'interior', 'minimal'],
    allowDownload: 1,
    hoursAgo: 6,
  },
  {
    id: 'id4',
    mediaId: 'm_id4',
    creatorId: 'u_sara',
    categoryId: 'c_art_form',
    title: 'Shapes',
    description: 'Black, tan, and terracotta shapes overlap on a light surface.',
    asset: 'assets/home/home-4.jpg',
    tags: ['geometric', 'minimal', 'terracotta'],
    allowDownload: 1,
    hoursAgo: 8,
  },
  {
    id: 'id5',
    mediaId: 'm_id5',
    creatorId: 'u_rio',
    categoryId: 'c_night',
    title: 'Night Photography',
    description: 'Starry skies stretch calmly above dark canyon silhouettes.',
    asset: 'assets/search/night-photography.jpg',
    tags: ['night', 'stars', 'landscape'],
    allowDownload: 1,
    hoursAgo: 10,
  },
  {
    id: 'id6',
    mediaId: 'm_id6',
    creatorId: 'u_aya',
    categoryId: 'c_studio',
    title: 'Studio Objects',
    description: 'Curated home decor pieces arranged on a quiet studio shelf.',
    asset: 'assets/search/studio-objects.jpg',
    tags: ['still-life', 'ceramic', 'interior'],
    allowDownload: 1,
    hoursAgo: 12,
  },
  {
    id: 'id7',
    mediaId: 'm_id7',
    creatorId: 'u_sara',
    categoryId: 'c_everyday',
    title: 'Everyday Style',
    description: 'Leather flats paired with a white ceramic mug in morning light.',
    asset: 'assets/search/everyday-style.jpg',
    tags: ['minimal', 'editorial', 'ceramic'],
    allowDownload: 0,
    hoursAgo: 14,
  },
  {
    id: 'id8',
    mediaId: 'm_id8',
    creatorId: 'u_rio',
    categoryId: 'c_night',
    title: 'Midnight Drive',
    description: 'Dashboard glow and quiet road reflections after midnight.',
    asset: 'assets/search/midnight-drive.jpg',
    tags: ['night', 'urban', 'moody'],
    allowDownload: 1,
    hoursAgo: 16,
  },
  {
    id: 'id9',
    mediaId: 'm_id9',
    creatorId: 'u_rio',
    categoryId: 'c_architecture',
    title: 'City From Above',
    description: 'Aerial view of glowing avenues and warm dusk rooftops.',
    asset: 'assets/search/city-from-above.jpg',
    tags: ['urban', 'architecture', 'night'],
    allowDownload: 1,
    hoursAgo: 18,
  },
  {
    id: 'id10',
    mediaId: 'm_id10',
    creatorId: 'u_aya',
    categoryId: 'c_architecture',
    title: 'Palm Skyline',
    description: 'Late afternoon palm silhouettes framing a distant city horizon.',
    asset: 'assets/profile/coverImage.jpg',
    tags: ['landscape', 'warm', 'architecture'],
    allowDownload: 1,
    hoursAgo: 20,
  },
  {
    id: 'id11',
    mediaId: 'm_id11',
    creatorId: 'u_rio',
    categoryId: 'c_everyday',
    title: 'Blue Court',
    description: 'A basketball rests on painted concrete lines in crisp daylight.',
    asset: 'assets/profile/board1a.jpg',
    tags: ['court', 'geometric', 'light'],
    allowDownload: 1,
    hoursAgo: 24,
  },
  {
    id: 'id12',
    mediaId: 'm_id12',
    creatorId: 'u_rio',
    categoryId: 'c_photography',
    title: 'Sunset Hoop',
    description: 'Warm sunset light behind an outdoor basketball backboard.',
    asset: 'assets/profile/board1b.jpg',
    tags: ['warm', 'court', 'light'],
    allowDownload: 1,
    hoursAgo: 28,
  },
  {
    id: 'id13',
    mediaId: 'm_id13',
    creatorId: 'u_sara',
    categoryId: 'c_everyday',
    title: 'Morning Fairway',
    description: 'Swing study across a freshly trimmed green course.',
    asset: 'assets/profile/board2a.jpg',
    tags: ['outdoor', 'motion', 'landscape'],
    allowDownload: 0,
    hoursAgo: 32,
  },
  {
    id: 'id14',
    mediaId: 'm_id14',
    creatorId: 'u_sara',
    categoryId: 'c_photography',
    title: 'Striped Turf',
    description: 'Parallel lawn patterns cut cleanly across morning grass.',
    asset: 'assets/profile/board2b.jpg',
    tags: ['geometric', 'outdoor', 'minimal'],
    allowDownload: 1,
    hoursAgo: 36,
  },
  {
    id: 'id15',
    mediaId: 'm_id15',
    creatorId: 'u_aya',
    categoryId: 'c_photography',
    title: 'Quiet Companion',
    description: 'Selective focus portrait of a resting black-and-tan dog.',
    asset: 'assets/profile/board3a.jpg',
    tags: ['portrait', 'warm', 'light'],
    allowDownload: 1,
    hoursAgo: 40,
  },
  {
    id: 'id16',
    mediaId: 'm_id16',
    creatorId: 'u_aya',
    categoryId: 'c_photography',
    title: 'Playful Portrait',
    description: 'Close-up candid expression captured in natural outdoor shade.',
    asset: 'assets/profile/board3b.jpg',
    tags: ['portrait', 'outdoor', 'editorial'],
    allowDownload: 0,
    hoursAgo: 44,
  },
  {
    id: 'id17',
    mediaId: 'm_id17',
    creatorId: 'u_sara',
    categoryId: 'c_studio',
    title: 'Evening Plate',
    description: 'Seared salmon and fresh garnish arranged for warm dinner light.',
    asset: 'assets/profile/board4a.jpg',
    tags: ['still-life', 'warm', 'editorial'],
    allowDownload: 1,
    hoursAgo: 48,
  },
  {
    id: 'id18',
    mediaId: 'm_id18',
    creatorId: 'u_sara',
    categoryId: 'c_studio',
    title: 'Table Spread',
    description: 'Charred vegetables and rustic tableware photographed overhead.',
    asset: 'assets/profile/board4b.jpg',
    tags: ['still-life', 'editorial', 'warm'],
    allowDownload: 1,
    hoursAgo: 52,
  },
];

const ORIGINAL_STUDIO_PINS = [
  {
    id: 'id19',
    mediaId: 'm_id19',
    creatorId: 'u_aya',
    categoryId: 'c_art_form',
    title: 'Terracotta Arch Study',
    description: 'Original geometric paper study balancing terracotta arcs on warm cream.',
    tags: ['geometric', 'terracotta', 'minimal'],
    allowDownload: 1,
    width: 900,
    height: 1350,
    palette: ['#FAF6F2', '#C96F4B', '#241F20', '#E8D5C4'],
    shape: 'arch',
    hoursAgo: 56,
  },
  {
    id: 'id20',
    mediaId: 'm_id20',
    creatorId: 'u_aya',
    categoryId: 'c_photography',
    title: 'Linen Shadow Horizon',
    description: 'Original wide-format tonal study inspired by afternoon linen curtains.',
    tags: ['still-life', 'interior', 'minimal'],
    allowDownload: 1,
    width: 1500,
    height: 950,
    palette: ['#F4F2F0', '#9E938B', '#241F20', '#DCD5CE'],
    shape: 'horizon',
    hoursAgo: 60,
  },
  {
    id: 'id21',
    mediaId: 'm_id21',
    creatorId: 'u_sara',
    categoryId: 'c_art_form',
    title: 'Monolith Balance',
    description: 'Original sculptural composition exploring charcoal vertical blocks and balance.',
    tags: ['sculpture', 'minimal', 'geometric'],
    allowDownload: 1,
    width: 960,
    height: 1280,
    palette: ['#F5F0EB', '#241F20', '#696466', '#D8CFC7'],
    shape: 'monolith',
    hoursAgo: 64,
  },
  {
    id: 'id22',
    mediaId: 'm_id22',
    creatorId: 'u_rio',
    categoryId: 'c_architecture',
    title: 'Courtyard Grid 04',
    description: 'Original architectural proportion grid cast in slate and soft sandstone.',
    tags: ['architecture', 'geometric', 'light'],
    allowDownload: 1,
    width: 1440,
    height: 960,
    palette: ['#ECE7E2', '#4F5A65', '#C2A88D', '#241F20'],
    shape: 'grid',
    hoursAgo: 70,
  },
  {
    id: 'id23',
    mediaId: 'm_id23',
    creatorId: 'u_aya',
    categoryId: 'c_studio',
    title: 'Vessel Silhouette No. 2',
    description: 'Original studio silhouette examining ceramic symmetry against parchment paper.',
    tags: ['ceramic', 'still-life', 'minimal'],
    allowDownload: 1,
    width: 900,
    height: 1300,
    palette: ['#FAF6F2', '#5A4A42', '#D9C8B8', '#241F20'],
    shape: 'vessel',
    hoursAgo: 76,
  },
  {
    id: 'id24',
    mediaId: 'm_id24',
    creatorId: 'u_rio',
    categoryId: 'c_night',
    title: 'Nocturne Window',
    description: 'Original night light frame contrasting deep indigo walls with warm amber.',
    tags: ['night', 'moody', 'light'],
    allowDownload: 0,
    width: 1000,
    height: 1400,
    palette: ['#1D222B', '#E5A854', '#394352', '#F4F2F0'],
    shape: 'window',
    hoursAgo: 84,
  },
  {
    id: 'id25',
    mediaId: 'm_id25',
    creatorId: 'u_sara',
    categoryId: 'c_everyday',
    title: 'Paper Fold Sketch',
    description: 'Original diagonal paper fold composition for tactile editorial layouts.',
    tags: ['editorial', 'minimal', 'warm'],
    allowDownload: 1,
    width: 1200,
    height: 1200,
    palette: ['#F4F2F0', '#B98D68', '#E2D8CE', '#241F20'],
    shape: 'diagonal',
    hoursAgo: 92,
  },
  {
    id: 'id26',
    mediaId: 'm_id26',
    creatorId: 'u_aya',
    categoryId: 'c_photography',
    title: 'Sunlit Alcove',
    description: 'Original soft-gradient interior frame inspired by plaster alcoves at dusk.',
    tags: ['interior', 'light', 'warm'],
    allowDownload: 1,
    width: 920,
    height: 1380,
    palette: ['#F6EDE4', '#C88D66', '#696466', '#241F20'],
    shape: 'arch',
    hoursAgo: 100,
  },
  {
    id: 'id27',
    mediaId: 'm_id27',
    creatorId: 'u_rio',
    categoryId: 'c_architecture',
    title: 'Concrete Canopy',
    description: 'Original wide architectural perspective of cantilevered concrete planes.',
    tags: ['architecture', 'urban', 'minimal'],
    allowDownload: 1,
    width: 1600,
    height: 1000,
    palette: ['#E9E6E2', '#3F4247', '#A59E97', '#241F20'],
    shape: 'horizon',
    hoursAgo: 112,
  },
  {
    id: 'id28',
    mediaId: 'm_id28',
    creatorId: 'u_sara',
    categoryId: 'c_art_form',
    title: 'Ochre Orbit',
    description: 'Original abstract graphic combining overlapping ochre spheres and ink lines.',
    tags: ['abstract', 'warm', 'geometric'],
    allowDownload: 1,
    width: 960,
    height: 1360,
    palette: ['#FAF6F2', '#D49A3A', '#241F20', '#E5D3B3'],
    shape: 'orbit',
    hoursAgo: 124,
  },
  {
    id: 'id29',
    mediaId: 'm_id29',
    creatorId: 'u_aya',
    categoryId: 'c_studio',
    title: 'Stoneware Pair',
    description: 'Original balanced composition of muted stoneware forms in morning shadow.',
    tags: ['ceramic', 'still-life', 'interior'],
    allowDownload: 1,
    width: 900,
    height: 1250,
    palette: ['#F2EFEA', '#7A6F68', '#C6BEB7', '#241F20'],
    shape: 'vessel',
    hoursAgo: 140,
  },
  {
    id: 'id30',
    mediaId: 'm_id30',
    creatorId: 'u_rio',
    categoryId: 'c_night',
    title: 'Harbor Dusk Signal',
    description: 'Original wide landscape study of twilight water and distant warm beacons.',
    tags: ['night', 'landscape', 'moody'],
    allowDownload: 1,
    width: 1520,
    height: 960,
    palette: ['#222731', '#516075', '#DF8A52', '#EAE6E1'],
    shape: 'horizon',
    hoursAgo: 160,
  },
  {
    id: 'id31',
    mediaId: 'm_id31',
    creatorId: 'u_sara',
    categoryId: 'c_everyday',
    title: 'Editorial Margin',
    description: 'Original typographic grid study celebrating calm margins and charcoal rules.',
    tags: ['editorial', 'geometric', 'minimal'],
    allowDownload: 1,
    width: 940,
    height: 1320,
    palette: ['#FFFFFF', '#241F20', '#E8E4E1', '#696466'],
    shape: 'grid',
    hoursAgo: 185,
  },
  {
    id: 'id32',
    mediaId: 'm_id32',
    creatorId: 'u_aya',
    categoryId: 'c_art_form',
    title: 'Warm Relief No. 7',
    description: 'Original layered relief study inspired by matte clay and sunlit walls.',
    tags: ['sculpture', 'terracotta', 'abstract'],
    allowDownload: 1,
    width: 1000,
    height: 1400,
    palette: ['#F8F1EA', '#B85D43', '#4A3F3B', '#E3CEBC'],
    shape: 'monolith',
    hoursAgo: 210,
  },
];

export const generateOriginalArtworkBuffer = async ({
  width,
  height,
  palette,
  shape,
  label = 'FOLIO STUDY',
}) => {
  const [bg, primary, secondary, accent] = palette;
  let body = '';

  if (shape === 'arch') {
    body = `
      <rect x="${Math.round(width * 0.14)}" y="${Math.round(height * 0.12)}" width="${Math.round(width * 0.72)}" height="${Math.round(height * 0.76)}" rx="${Math.round(width * 0.36)}" fill="${accent}" />
      <rect x="${Math.round(width * 0.25)}" y="${Math.round(height * 0.26)}" width="${Math.round(width * 0.5)}" height="${Math.round(height * 0.62)}" rx="${Math.round(width * 0.25)}" fill="${primary}" />
      <circle cx="${Math.round(width * 0.5)}" cy="${Math.round(height * 0.45)}" r="${Math.round(width * 0.11)}" fill="${secondary}" />
    `;
  } else if (shape === 'horizon') {
    body = `
      <rect x="0" y="${Math.round(height * 0.56)}" width="${width}" height="${Math.round(height * 0.44)}" fill="${primary}" />
      <rect x="0" y="${Math.round(height * 0.52)}" width="${width}" height="${Math.round(height * 0.04)}" fill="${accent}" />
      <circle cx="${Math.round(width * 0.72)}" cy="${Math.round(height * 0.34)}" r="${Math.round(height * 0.16)}" fill="${secondary}" opacity="0.88" />
    `;
  } else if (shape === 'monolith') {
    body = `
      <rect x="${Math.round(width * 0.16)}" y="${Math.round(height * 0.14)}" width="${Math.round(width * 0.32)}" height="${Math.round(height * 0.72)}" rx="18" fill="${primary}" />
      <rect x="${Math.round(width * 0.52)}" y="${Math.round(height * 0.28)}" width="${Math.round(width * 0.32)}" height="${Math.round(height * 0.58)}" rx="18" fill="${accent}" />
      <circle cx="${Math.round(width * 0.68)}" cy="${Math.round(height * 0.2)}" r="${Math.round(width * 0.09)}" fill="${secondary}" />
    `;
  } else if (shape === 'grid') {
    body = `
      <rect x="${Math.round(width * 0.1)}" y="${Math.round(height * 0.12)}" width="${Math.round(width * 0.38)}" height="${Math.round(height * 0.34)}" rx="16" fill="${primary}" />
      <rect x="${Math.round(width * 0.52)}" y="${Math.round(height * 0.12)}" width="${Math.round(width * 0.38)}" height="${Math.round(height * 0.54)}" rx="16" fill="${accent}" />
      <rect x="${Math.round(width * 0.1)}" y="${Math.round(height * 0.5)}" width="${Math.round(width * 0.38)}" height="${Math.round(height * 0.36)}" rx="16" fill="${secondary}" />
      <rect x="${Math.round(width * 0.52)}" y="${Math.round(height * 0.7)}" width="${Math.round(width * 0.38)}" height="${Math.round(height * 0.16)}" rx="16" fill="${primary}" opacity="0.7" />
    `;
  } else if (shape === 'vessel') {
    body = `
      <ellipse cx="${Math.round(width * 0.5)}" cy="${Math.round(height * 0.64)}" rx="${Math.round(width * 0.28)}" ry="${Math.round(height * 0.22)}" fill="${primary}" />
      <rect x="${Math.round(width * 0.4)}" y="${Math.round(height * 0.28)}" width="${Math.round(width * 0.2)}" height="${Math.round(height * 0.22)}" rx="12" fill="${primary}" />
      <ellipse cx="${Math.round(width * 0.5)}" cy="${Math.round(height * 0.28)}" rx="${Math.round(width * 0.14)}" ry="${Math.round(height * 0.03)}" fill="${secondary}" />
      <rect x="${Math.round(width * 0.12)}" y="${Math.round(height * 0.84)}" width="${Math.round(width * 0.76)}" height="${Math.round(height * 0.04)}" rx="8" fill="${accent}" />
    `;
  } else if (shape === 'window') {
    body = `
      <rect x="${Math.round(width * 0.2)}" y="${Math.round(height * 0.14)}" width="${Math.round(width * 0.6)}" height="${Math.round(height * 0.56)}" rx="24" fill="${secondary}" />
      <rect x="${Math.round(width * 0.26)}" y="${Math.round(height * 0.2)}" width="${Math.round(width * 0.48)}" height="${Math.round(height * 0.44)}" rx="16" fill="${primary}" />
      <polygon points="${Math.round(width * 0.26)},${Math.round(height * 0.64)} ${Math.round(width * 0.74)},${Math.round(height * 0.64)} ${Math.round(width * 0.88)},${Math.round(height * 0.92)} ${Math.round(width * 0.12)},${Math.round(height * 0.92)}" fill="${primary}" opacity="0.22" />
    `;
  } else if (shape === 'diagonal') {
    body = `
      <polygon points="0,0 ${width},0 0,${height}" fill="${accent}" />
      <polygon points="${width},0 ${width},${height} 0,${height}" fill="${primary}" opacity="0.82" />
      <circle cx="${Math.round(width * 0.5)}" cy="${Math.round(height * 0.5)}" r="${Math.round(Math.min(width, height) * 0.18)}" fill="${secondary}" />
    `;
  } else {
    body = `
      <circle cx="${Math.round(width * 0.42)}" cy="${Math.round(height * 0.42)}" r="${Math.round(width * 0.28)}" fill="${primary}" />
      <circle cx="${Math.round(width * 0.62)}" cy="${Math.round(height * 0.58)}" r="${Math.round(width * 0.22)}" fill="${accent}" />
      <line x1="${Math.round(width * 0.14)}" y1="${Math.round(height * 0.8)}" x2="${Math.round(width * 0.86)}" y2="${Math.round(height * 0.2)}" stroke="${secondary}" stroke-width="10" />
    `;
  }

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <rect width="${width}" height="${height}" fill="${bg}" />
      ${body}
      <text x="${Math.round(width * 0.08)}" y="${Math.round(height * 0.94)}" font-family="sans-serif" font-size="22" letter-spacing="4" fill="${secondary}" opacity="0.55">${label}</text>
    </svg>
  `;

  return sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toBuffer();
};

const toMysqlUtc = (date) =>
  date.toISOString().slice(0, 23).replace('T', ' ');

export const seedDatabase = async (config = loadConfig()) => {
  await ensureUploadDirs(config.uploadDir);
  const pool = createDbPool(config.db);

  try {
    const passwordHash = await argon2.hash(DEMO_PASSWORD, {
      type: argon2.argon2id,
    });

    for (const user of SEED_USERS) {
      let coverKey = null;
      let coverMediumKey = null;
      let coverRevision = '1';
      if (user.coverAsset) {
        const coverBuffer = await fs.readFile(path.join(repoRoot, user.coverAsset));
        const stored = await processAndStoreProfileImage({
          buffer: coverBuffer,
          uploadDir: config.uploadDir,
          kind: 'cover',
          mediaId: `u_cover_${user.id}`,
        });
        coverKey = stored.key;
        coverMediumKey = stored.secondaryKey;
        coverRevision = stored.revision;
      }

      await pool.query(
        `INSERT INTO users (id, email, username, display_name, bio, password_hash, cover_key, cover_medium_key, cover_revision)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           display_name = VALUES(display_name),
           bio = VALUES(bio),
           cover_key = VALUES(cover_key),
           cover_medium_key = VALUES(cover_medium_key),
           cover_revision = VALUES(cover_revision)`,
        [
          user.id,
          user.email,
          user.username,
          user.displayName,
          user.bio,
          passwordHash,
          coverKey,
          coverMediumKey,
          coverRevision,
        ]
      );
    }

    for (const category of SEED_CATEGORIES) {
      await pool.query(
        `INSERT INTO categories (id, name, slug)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE name = VALUES(name)`,
        [category.id, category.name, category.slug]
      );
    }

    const baseTime = new Date('2026-12-15T12:00:00.000Z').getTime();

    const upsertTag = async (rawTag) => {
      const normalized = rawTag.trim().toLowerCase();
      const tagId = `tag_${normalized.replace(/[^a-z0-9_-]/g, '_')}`;
      await pool.query(
        `INSERT INTO tags (id, normalized_name)
         VALUES (?, ?)
         ON DUPLICATE KEY UPDATE normalized_name = VALUES(normalized_name)`,
        [tagId, normalized]
      );
      const [rows] = await pool.query(
        'SELECT id FROM tags WHERE normalized_name = ? LIMIT 1',
        [normalized]
      );
      return rows[0].id;
    };

    const upsertPin = async (pin, buffer, rewardEligible) => {
      const processed = await processAndStorePinImage({
        buffer,
        uploadDir: config.uploadDir,
        mediaId: pin.mediaId,
      });

      const publishedAt = toMysqlUtc(new Date(baseTime - pin.hoursAgo * 3600 * 1000));

      await pool.query(
        `INSERT INTO pins (
           id, creator_id, category_id, title, description,
           status, published_at, allow_download, reward_eligible
         )
         VALUES (?, ?, ?, ?, ?, 'published', ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           category_id = VALUES(category_id),
           title = VALUES(title),
           description = VALUES(description),
           allow_download = VALUES(allow_download),
           reward_eligible = VALUES(reward_eligible)`,
        [
          pin.id,
          pin.creatorId,
          pin.categoryId,
          pin.title,
          pin.description,
          publishedAt,
          pin.allowDownload,
          rewardEligible,
        ]
      );

      await pool.query(
        `INSERT INTO pin_images (
           id, pin_id, display_key, thumb_key, tiny_key, small_key, medium_key,
           download_key, revision, width, height, tiny_data_uri, position
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
         ON DUPLICATE KEY UPDATE
           display_key = VALUES(display_key),
           thumb_key = VALUES(thumb_key),
           tiny_key = VALUES(tiny_key),
           small_key = VALUES(small_key),
           medium_key = VALUES(medium_key),
           download_key = VALUES(download_key),
           revision = VALUES(revision),
           width = VALUES(width),
           height = VALUES(height),
           tiny_data_uri = VALUES(tiny_data_uri)`,
        [
          processed.id,
          pin.id,
          processed.displayKey,
          processed.thumbKey,
          processed.tinyKey,
          processed.smallKey,
          processed.mediumKey,
          processed.downloadKey,
          processed.revision,
          processed.width,
          processed.height,
          processed.tinyDataUri,
        ]
      );

      for (const tagName of pin.tags) {
        const tagId = await upsertTag(tagName);
        await pool.query(
          `INSERT IGNORE INTO pin_tags (pin_id, tag_id) VALUES (?, ?)`,
          [pin.id, tagId]
        );
      }
    };

    for (const pin of UNSPLASH_PINS) {
      const buffer = await fs.readFile(path.join(repoRoot, pin.asset));
      await upsertPin(pin, buffer, 0);
    }

    for (const pin of ORIGINAL_STUDIO_PINS) {
      const buffer = await generateOriginalArtworkBuffer({
        width: pin.width,
        height: pin.height,
        palette: pin.palette,
        shape: pin.shape,
      });
      await upsertPin(pin, buffer, 1);
    }

    const seedBoards = [
      {
        id: 'b_aya_interiors',
        ownerId: 'u_aya',
        title: 'Quiet Interiors',
        description: 'Soft natural window light and calm ceramic details.',
        isPrivate: 0,
        pinIds: ['id1', 'id3', 'id6', 'id20'],
      },
      {
        id: 'b_aya_private_refs',
        ownerId: 'u_aya',
        title: 'Private Study Notes',
        description: 'Personal lighting and composition references.',
        isPrivate: 1,
        pinIds: ['id2', 'id4'],
      },
      {
        id: 'b_rio_night',
        ownerId: 'u_rio',
        title: 'After Dark',
        description: 'Night drives, skyline glow, and starry roads.',
        isPrivate: 0,
        pinIds: ['id5', 'id8', 'id9'],
      },
    ];

    for (const board of seedBoards) {
      await pool.query(
        `INSERT INTO boards (id, owner_id, title, description, is_private)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           title = VALUES(title),
           description = VALUES(description),
           is_private = VALUES(is_private)`,
        [board.id, board.ownerId, board.title, board.description, board.isPrivate]
      );

      for (const pinId of board.pinIds) {
        await pool.query(
          `INSERT IGNORE INTO board_pins (board_id, pin_id) VALUES (?, ?)`,
          [board.id, pinId]
        );
      }
    }

    const seedLikes = [
      ['u_rio', 'id1'],
      ['u_sara', 'id1'],
      ['u_rio', 'id3'],
      ['u_aya', 'id2'],
      ['u_aya', 'id5'],
      ['u_sara', 'id19'],
      ['u_rio', 'id19'],
    ];

    for (const [userId, pinId] of seedLikes) {
      await pool.query(
        `INSERT IGNORE INTO likes (user_id, pin_id) VALUES (?, ?)`,
        [userId, pinId]
      );
    }

    const [pinCountRows] = await pool.query(
      "SELECT COUNT(*) AS count FROM pins WHERE status = 'published' AND deleted_at IS NULL"
    );
    const [userCountRows] = await pool.query('SELECT COUNT(*) AS count FROM users');

    return {
      database: config.db.database,
      users: Number(userCountRows[0].count),
      pins: Number(pinCountRows[0].count),
    };
  } finally {
    await pool.end();
  }
};

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  seedDatabase()
    .then((result) => {
      console.log(
        `Seed complete on ${result.database}: ${result.users} users, ${result.pins} published pins.`
      );
    })
    .catch((error) => {
      console.error('Seed failed:', error.message);
      process.exit(1);
    });
}
