
/**
 * Vercel Serverless Function
 * Securely proxies call recordings from Genesys Cloud UAE to the frontend.
 */
export default async function handler(req, res) {
  const { id, token: queryToken } = req.query; // Conversation ID and optional token
  const token = process.env.GENESYS_ACCESS_TOKEN || queryToken;
  const region = 'mec1.pure.cloud'; // UAE Region

  // 1. Validate environment
  if (!token || token === 'undefined' || token.trim() === '') {
    return res.status(500).json({ 
      error: 'Backend Configuration Error', 
      message: 'No Genesys access token provided. Please log in again.' 
    });
  }

  if (!id) {
    return res.status(400).json({ error: 'Bad Request', message: 'Conversation ID is required.' });
  }

  try {
    // 2. Fetch recording metadata
    const listUrl = `https://api.${region}/api/v2/conversations/${id}/recordings?maxWaitMs=5000`;
    const listRes = await fetch(listUrl, {
      headers: { 
        'Authorization': `Bearer ${token}`, 
        'Accept': 'application/json' 
      }
    });

    if (!listRes.ok) {
      return res.status(listRes.status).json({ error: 'Genesys API Error', message: "Failed to locate recording." });
    }

    const recordings = await listRes.json();
    const recs = Array.isArray(recordings) ? recordings : [recordings];
    
    if (recs.length === 0) {
      return res.status(404).json({ error: 'Not Found', message: 'No recording artifacts found for this interaction.' });
    }

    const recording = recs.find(r => r.fileState === 'AVAILABLE' && r.media === 'AUDIO') || 
                      recs.find(r => r.fileState !== 'DELETED' && r.media === 'AUDIO') || 
                      recs[0];
    
    if (!recording || recording.fileState === 'DELETED') {
      return res.status(410).json({ error: 'Gone', message: 'Recording deleted.' });
    }

    // Attempt to get the media URI
    const mediaUrl = `https://api.${region}/api/v2/conversations/${id}/recordings/${recording.id}?format=MP3&download=true`;
    const mediaRes = await fetch(mediaUrl, {
      headers: { 'Authorization': `Bearer ${token}`, 'Accept': 'application/json' },
      redirect: 'follow'
    });

    if (mediaRes.status === 202) {
      return res.status(202).json({ error: 'Processing', message: 'Transcoding in progress.' });
    }

    if (!mediaRes.ok) {
      return res.status(mediaRes.status).json({ error: 'Media Error', message: 'Failed to generate media URI.' });
    }

    // Handle potential redirect to S3 (already followed)
    const contentType = mediaRes.headers.get('content-type') || '';
    if (contentType.includes('audio') || contentType.includes('mpeg') || contentType.includes('octet-stream')) {
      // If verification (HEAD request), just return 200
      if (req.method === 'HEAD') {
        return res.status(200).end();
      }
      const audioBuffer = await mediaRes.arrayBuffer();
      res.setHeader('Content-Type', contentType || 'audio/mpeg');
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).send(Buffer.from(audioBuffer));
    }

    const mediaData = await mediaRes.json();
    const finalMediaUri = mediaData.mediaUri || 
                          (mediaData.mediaUris && mediaData.mediaUris.web ? mediaData.mediaUris.web.uri : null) ||
                          (mediaData.mediaUris && mediaData.mediaUris.mp3 ? mediaData.mediaUris.mp3.uri : null);

    if (!finalMediaUri || finalMediaUri.trim() === '') {
      return res.status(404).json({ error: 'No URI', message: 'Media URI missing from response.' });
    }

    // If verification (HEAD request), just return 200 if we found a URI
    if (req.method === 'HEAD') {
      return res.status(200).end();
    }

    const audioRes = await fetch(finalMediaUri);
    if (!audioRes.ok) {
      return res.status(audioRes.status).json({ error: 'Stream Error', message: 'S3 rejected the stream.' });
    }

    const audioContentType = audioRes.headers.get('content-type') || 'audio/mpeg';
    res.setHeader('Content-Type', audioContentType);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Access-Control-Allow-Origin', '*');

    const arrayBuffer = await audioRes.arrayBuffer();
    return res.status(200).send(Buffer.from(arrayBuffer));

  } catch (err) {
    return res.status(500).json({ error: 'Internal Error', message: err.message });
  }
}
