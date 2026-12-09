import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';

export default function AuthenticatedImage({
  src,
  alt = '',
  onLoad,
  onError,
  ...imgProps
}) {
  const { authFetch } = useAuth();
  const [objectUrl, setObjectUrl] = useState('');
  const [failed, setFailed] = useState(false);

  const onErrorRef = useRef(onError);
  const onLoadRef = useRef(onLoad);
  const reportedErrorRef = useRef(false);

  onErrorRef.current = onError;
  onLoadRef.current = onLoad;

  useEffect(() => {
    let cancelled = false;
    let localObjectUrl = '';
    reportedErrorRef.current = false;

    async function loadImage() {
      if (!src) {
        if (!cancelled) {
          setObjectUrl('');
          setFailed(true);
          if (!reportedErrorRef.current) {
            reportedErrorRef.current = true;
            onErrorRef.current?.();
          }
        }
        return;
      }

      try {
        if (!cancelled) {
          setFailed(false);
          setObjectUrl('');
        }

        let requestPath = String(src).trim();

        if (
          requestPath.startsWith('http://') ||
          requestPath.startsWith('https://')
        ) {
          const parsedUrl = new URL(requestPath);
          requestPath = `${parsedUrl.pathname}${parsedUrl.search}`;
        }

        if (!requestPath.startsWith('/api/uploads/')) {
          requestPath = `/api/uploads/${encodeURIComponent(
            requestPath.replace(/^\/+/, '')
          )}`;
        }

        const response = await authFetch(requestPath);

        if (!response.ok) {
          throw new Error(`Image request failed: ${response.status}`);
        }

        const blob = await response.blob();
        localObjectUrl = URL.createObjectURL(blob);

        if (!cancelled) {
          setObjectUrl(localObjectUrl);
        } else {
          URL.revokeObjectURL(localObjectUrl);
        }
      } catch (error) {
        console.error('Failed to load authenticated image:', error);

        if (!cancelled) {
          setFailed(true);
          if (!reportedErrorRef.current) {
            reportedErrorRef.current = true;
            onErrorRef.current?.();
          }
        }
      }
    }

    loadImage();

    return () => {
      cancelled = true;

      if (localObjectUrl) {
        URL.revokeObjectURL(localObjectUrl);
      }
    };
  }, [src, authFetch]);

  if (failed || !objectUrl) {
    return null;
  }

  return (
    <img
      {...imgProps}
      src={objectUrl}
      alt={alt}
      onLoad={(event) => onLoadRef.current?.(event)}
      onError={() => {
        if (!reportedErrorRef.current) {
          reportedErrorRef.current = true;
          onErrorRef.current?.();
        }
      }}
    />
  );
}