const express = require('express');
const axios = require('axios');
const cheerio = require('cheerio');
const cors = require('cors');

const app = express();
const port = process.env.PORT || 3000;

// ganti url situs anda
app.use(cors({
  origin: (origin, callback) => {
    const allowedOrigins = ['https://zannmods.my.id', 'http://localhost:3000'];
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  methods: ['GET', 'POST'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));


const axiosInstance = axios.create({
  maxRedirects: 10,
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    'Accept': '*/*',
    'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
    'X-Requested-With': 'XMLHttpRequest',
  },
});

// Instagram Downloader Function
async function instaDownloader(instaUrl) {
  try {
    console.log(`Fetching token for URL: ${instaUrl}`);
    const verify = await axiosInstance.post(
      'https://saveinsta.to/api/userverify',
      new URLSearchParams({ url: instaUrl }).toString(),
      {
        referrer: 'https://saveinsta.to/en',
        referrerPolicy: 'strict-origin-when-cross-origin',
      }
    );

    console.log('Verify response:', verify.status, verify.data);
    const token = verify.data?.token;
    if (!token) throw new Error('Gagal mendapatkan token! Response: ' + JSON.stringify(verify.data));

    console.log(`Token obtained: ${token}`);
    const params = new URLSearchParams({
      q: instaUrl,
      t: 'media',
      lang: 'en',
      v: 'v2',
      cftoken: token,
    }).toString();

    console.log(`Fetching media with params: ${params}`);
    const ajaxSearch = await axiosInstance.post(
      'https://saveinsta.to/api/ajaxSearch',
      params,
      {
        referrer: 'https://saveinsta.to/en',
        referrerPolicy: 'strict-origin-when-cross-origin',
      }
    );

    console.log('AjaxSearch response:', ajaxSearch.status, ajaxSearch.data);
    const html = ajaxSearch.data?.data || '';
    if (!html) throw new Error('No HTML data returned from ajaxSearch');

    const $ = cheerio.load(html);
    const result = { image: [], video: [], creator: '' };

    const creator = $('meta[name="author"]').attr('content') || $('a[href*="/profile"]').text().trim() || 'Unknown';
    result.creator = creator;

    $('li').each((_, el) => {
      const options = $(el).find('.photo-option select option');
      let maxPx = 0,
        bestImg = null;

      options.each((_, opt) => {
        const url = $(opt).attr('value');
        const px = $(opt).text().match(/\d+/g);
        const totalPx = px ? px.reduce((a, b) => a * b, 1) : 0;
        if (totalPx > maxPx) {
          maxPx = totalPx;
          bestImg = url;
        }
      });

      if (bestImg) result.image.push(bestImg);

      $(el).find('.download-items__btn a').each((_, a) => {
        const url = $(a).attr('href');
        const txt = $(a).text().toLowerCase();
        if (txt.includes('download video') && url) result.video.push(url);
      });
    });

    console.log('Parsed result:', result);
    return result;
  } catch (error) {
    console.error('InstaDownloader error:', error.message, error.stack);
    throw new Error(`Failed to fetch Instagram data: ${error.message}`);
  }
}

// TikTok Downloader Function
async function tiktokDownloader(url) {
  try {
    const data = new URLSearchParams({
      'id': url,
      'locale': 'id',
      'tt': 'a1lhWENh'
    });

    const headers = {
      'HX-Request': true,
      'HX-Trigger': '_gcaptcha_pt',
      'HX-Target': 'target',
      'HX-Current-URL': 'https://ssstik.io/id',
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      'User-Agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36',
      'Referer': 'https://ssstik.io/id'
    };

    const response = await axiosInstance.post('https://ssstik.io/abc?url=dl', data, { headers });
    const html = response.data;

    const $ = cheerio.load(html);

    const author = $('#avatarAndTextUsual h2').text().trim() || 'Unknown';
    const title = $('#avatarAndTextUsual p').text().trim() || 'No title';
    const image = $('#avatarAndTextUsual img.result_author').attr('src') || '';
    const video = $('.result_overlay_buttons a.download_link.without_watermark').attr('href') || '';
    const audio = $('.result_overlay_buttons a.download_link.music').attr('href') || '';

    const imgLinks = [];
    $('img[data-splide-lazy]').each((_, element) => {
      const imgLink = $(element).attr('data-splide-lazy');
      if (imgLink) imgLinks.push(imgLink);
    });

    const result = {
      author,
      title,
      image,
      result: video || imgLinks,
      audio
    };

    return result;
  } catch (error) {
    console.error('TikTok Downloader error:', error.message, error.stack);
    throw new Error(`Failed to fetch TikTok data: ${error.message}`);
  }
}

// API Endpoint for Instagram
app.post('/api/instagram', async (req, res) => {
  const { url } = req.body;

  console.log('Instagram API request received:', { url });

  if (!url) {
    return res.status(400).json({ error: 'URL is required' });
  }

  try {
    const data = await instaDownloader(url);
    if (data && (data.image.length > 0 || data.video.length > 0)) {
      res.json({ creator: data.creator, result: { image: data.image, video: data.video } });
    } else {
      res.status(404).json({ error: 'Data media tidak ditemukan' });
    }
  } catch (error) {
    console.error('Instagram API error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// API Endpoint for TikTok
app.post('/api/tiktok', async (req, res) => {
  const { url } = req.body;

  console.log('TikTok API request received:', { url });

  if (!url) {
    return res.status(400).json({ error: 'URL is required' });
  }

  try {
    const data = await tiktokDownloader(url);
    if (data && (data.result || data.audio)) {
      res.json({ result: data });
    } else {
      res.status(404).json({ error: 'Data video tidak ditemukan' });
    }
  } catch (error) {
    console.error('TikTok API error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// Proxy endpoint for media download
app.get('/api/proxy', async (req, res) => {
  const { url, filename } = req.query;

  if (!url) {
    return res.status(400).json({ error: 'URL is required' });
  }

  try {
    const response = await axiosInstance.get(url, {
      responseType: 'stream',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      },
    });

    console.log('Proxy response headers:', response.headers);

    let contentType = 'application/octet-stream';
    if (filename?.toLowerCase().endsWith('.jpg') || filename?.toLowerCase().endsWith('.jpeg')) {
      contentType = 'image/jpeg';
    } else if (filename?.toLowerCase().endsWith('.mp4')) {
      contentType = 'video/mp4';
    } else if (filename?.toLowerCase().endsWith('.mp3')) {
      contentType = 'audio/mpeg';
    }

    res.set('Content-Type', contentType);
    const safeFilename = filename
      ? filename.replace(/[^a-zA-Z0-9.-]/g, '_').replace(/\.[^.]+$/, '') + (contentType === 'image/jpeg' ? '.jpg' : contentType === 'video/mp4' ? '.mp4' : contentType === 'audio/mpeg' ? '.mp3' : '')
      : 'download';
    res.set('Content-Disposition', `attachment; filename="${safeFilename}"`);
    console.log('Proxy response headers:', { contentType, safeFilename });

    response.data.pipe(res);
  } catch (error) {
    console.error('Proxy error:', error.message, error.stack);
    res.status(500).json({ error: `Failed to fetch media: ${error.message}` });
  }
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', message: 'Backend is running' });
});

// Serve static files (frontend)
app.use(express.static('public'));

// Start server
app.listen(port, () => {
  console.log(`Server running at http://localhost:${port}`);
});
