import { unlink } from 'fs/promises';
import path from 'path';
import type { CollectionConfig, GlobalConfig } from 'payload';
import { RECORDINGS_DIR } from '../../lib/recordings-store';

/* Recorded classes for the password-protected /recorded-classes/ page.
   A recording is either a video uploaded here, or a YouTube / Google Drive link. */

const loggedIn = ({ req }: { req: { user?: unknown } }) => Boolean(req.user);

export const Recordings: CollectionConfig = {
  slug: 'recordings',
  labels: { singular: 'Recorded class', plural: 'Recorded classes' },
  admin: {
    group: 'Online classes',
    useAsTitle: 'title',
    defaultColumns: ['title', 'course', 'recordedOn', 'published'],
    description: 'Videos students watch on the Recorded Classes page (menu → Recordings). Set the page password in "Recorded classes page".',
  },
  defaultSort: '-recordedOn',
  access: { read: loggedIn, create: loggedIn, update: loggedIn, delete: loggedIn },
  hooks: {
    afterChange: [
      async ({ doc, previousDoc }) => {
        const old = String(previousDoc?.videoFile || '');
        const keep = doc?.source !== 'link' ? String(doc?.videoFile || '') : '';
        if (old && old !== keep && /^[\w-]+\.(mp4|webm|mov|m4v|mkv)$/.test(old)) await unlink(path.join(RECORDINGS_DIR, old)).catch(() => {});
      },
    ],
    afterDelete: [
      async ({ doc }) => {
        const file = String(doc?.videoFile || '');
        if (/^[\w-]+\.(mp4|webm|mov|m4v|mkv)$/.test(file)) await unlink(path.join(RECORDINGS_DIR, file)).catch(() => {});
      },
    ],
  },
  fields: [
    { name: 'title', type: 'text', required: true, admin: { description: 'e.g. SEO Course, Class 4: Keyword research' } },
    {
      type: 'row',
      fields: [
        { name: 'course', type: 'relationship', relationTo: 'courses', admin: { width: '50%' } },
        { name: 'recordedOn', type: 'date', label: 'Class date', defaultValue: () => new Date().toISOString(), admin: { width: '50%', date: { pickerAppearance: 'dayOnly', displayFormat: 'd MMM yyyy' } } },
      ],
    },
    {
      name: 'source',
      type: 'radio',
      label: 'Video',
      defaultValue: 'upload',
      options: [
        { label: 'Upload a video file', value: 'upload' },
        { label: 'YouTube or Google Drive link', value: 'link' },
      ],
      admin: { layout: 'horizontal' },
    },
    {
      name: 'videoFile',
      type: 'text',
      label: 'Video file',
      admin: {
        condition: (d) => d?.source !== 'link',
        components: { Field: '/cms/components/RecordingUploader#RecordingUploader' },
      },
    },
    {
      name: 'videoUrl',
      type: 'text',
      label: 'Video link',
      admin: {
        condition: (d) => d?.source === 'link',
        description: 'YouTube (set to Unlisted) or Google Drive (Share → Anyone with the link).',
      },
      validate: (v: unknown, { siblingData }: { siblingData: Record<string, unknown> }) =>
        siblingData?.source !== 'link' || /^https:\/\/\S+$/.test(String(v || '')) || 'Paste a full link starting with https://',
    },
    { name: 'description', type: 'textarea', label: 'What this class covers', admin: { description: 'Optional. Shown under the video.' } },
    { name: 'published', type: 'checkbox', defaultValue: true, label: 'Show on the Recorded Classes page' },
  ],
};

export const RecordingsAccess: GlobalConfig = {
  slug: 'recordings-page',
  label: 'Recorded classes page',
  admin: { group: 'Online classes', description: 'Password for the Recorded Classes page. Share it with your students on WhatsApp.' },
  access: { read: loggedIn, update: loggedIn },
  fields: [
    {
      name: 'password',
      type: 'text',
      label: 'Page password',
      admin: { description: 'Students type this to open the page. Changing it signs everyone out, so they need the new password.' },
      validate: (v: unknown) => !v || String(v).trim().length >= 6 || 'Use at least 6 characters.',
    },
    { name: 'intro', type: 'textarea', label: 'Message on the page', admin: { description: 'Optional note shown above the videos.' } },
  ],
};
