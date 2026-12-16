export const computeVisibleFraction = (photoRect, viewportRect) => {
  if (!photoRect || !viewportRect) return 0;

  const photoHeight = Number(photoRect.height);
  const photoTop = Number(photoRect.y);
  const viewportTop = Number(viewportRect.top);
  const viewportBottom = Number(viewportRect.bottom);

  if (
    !Number.isFinite(photoHeight) ||
    !Number.isFinite(photoTop) ||
    !Number.isFinite(viewportTop) ||
    !Number.isFinite(viewportBottom) ||
    photoHeight <= 0 ||
    viewportBottom <= viewportTop
  ) {
    return 0;
  }

  const photoBottom = photoTop + photoHeight;
  const visibleTop = Math.max(photoTop, viewportTop);
  const visibleBottom = Math.min(photoBottom, viewportBottom);
  const visibleHeight = Math.max(0, visibleBottom - visibleTop);

  return Math.min(1, Math.max(0, visibleHeight / photoHeight));
};

export const isPhotoQualifiedVisible = (
  photoRect,
  viewportRect,
  threshold = 0.5
) => computeVisibleFraction(photoRect, viewportRect) >= threshold;
