import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': Deno.env.get('ALLOWED_ORIGIN') || 'https://gembooth.vercel.app',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Credentials': 'true',
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // Extract and verify JWT token
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    const token = authHeader.replace('Bearer ', '')
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const supabaseKey = Deno.env.get('SUPABASE_ANON_KEY')

    // Create client with auth header for RLS
    const supabase = createClient(supabaseUrl, supabaseKey, {
      global: {
        headers: { Authorization: authHeader },
      },
    })

    // Verify user authentication
    const { data: { user }, error: authError } = await supabase.auth.getUser(token)
    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    const { inputImage, mode, prompt, userId } = await req.json()

    // Verify userId matches authenticated user
    if (userId !== user.id) {
      return new Response(JSON.stringify({ error: 'User ID mismatch' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Validate required inputs
    if (!inputImage || !mode) {
      return new Response(JSON.stringify({ error: 'Missing required fields: inputImage, mode' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Validate prompt length if provided
    if (prompt && prompt.length > 2000) {
      return new Response(JSON.stringify({ error: 'Prompt exceeds maximum length of 2000 characters' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Validate base64 image format
    if (!inputImage.startsWith('data:image/')) {
      return new Response(JSON.stringify({ error: 'Invalid image format' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    const geminiApiKey = Deno.env.get('GEMINI_API_KEY')
    if (!geminiApiKey) {
      return new Response(JSON.stringify({ error: 'Server configuration error' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Use service role key for storage operations (bypassing RLS)
    const supabaseServiceUrl = Deno.env.get('SUPABASE_URL')
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const supabaseService = createClient(supabaseServiceUrl, supabaseServiceKey)
    
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image-preview:generateContent?key=${geminiApiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            role: 'user',
            parts: [
              { text: prompt || mode },
              { inlineData: { mimeType: 'image/jpeg', data: inputImage.split(',')[1] } }
            ]
          }],
          generationConfig: { responseModalities: ['TEXT', 'IMAGE'] }
        })
      }
    )

    if (!response.ok) {
      const errorText = await response.text()
      return new Response(JSON.stringify({ error: `AI service error: ${response.status}` }), {
        status: 502,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    const data = await response.json()

    // Validate Gemini API response
    if (!data.candidates || !data.candidates[0]) {
      return new Response(JSON.stringify({ error: 'Invalid AI response' }), {
        status: 502,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    const imagePart = data.candidates[0].content?.parts?.find(p => p.inlineData)
    if (!imagePart || !imagePart.inlineData?.data) {
      return new Response(JSON.stringify({ error: 'AI did not return an image' }), {
        status: 502,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    const imageData = imagePart.inlineData.data
    
    const inputFile = `${userId}/${crypto.randomUUID()}-input.jpg`
    const outputFile = `${userId}/${crypto.randomUUID()}-output.png`

    const inputBuffer = Uint8Array.from(atob(inputImage.split(',')[1]), c => c.charCodeAt(0))
    const outputBuffer = Uint8Array.from(atob(imageData), c => c.charCodeAt(0))

    // Upload images using service role (bypasses RLS)
    const { error: inputUploadError } = await supabaseService.storage
      .from('user-photos')
      .upload(inputFile, inputBuffer, { contentType: 'image/jpeg' })

    if (inputUploadError) {
      return new Response(JSON.stringify({ error: 'Failed to upload input image' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    const { error: outputUploadError } = await supabaseService.storage
      .from('user-photos')
      .upload(outputFile, outputBuffer, { contentType: 'image/png' })

    if (outputUploadError) {
      return new Response(JSON.stringify({ error: 'Failed to upload output image' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    const { data: { publicUrl: inputUrl } } = supabaseService.storage.from('user-photos').getPublicUrl(inputFile)
    const { data: { publicUrl: outputUrl } } = supabaseService.storage.from('user-photos').getPublicUrl(outputFile)

    const { data: photo, error: dbError } = await supabaseService.from('photos').insert({
      user_id: userId,
      input_image_url: inputUrl,
      output_image_url: outputUrl,
      mode,
      prompt: prompt || mode
    }).select().single()

    if (dbError) {
      return new Response(JSON.stringify({ error: 'Failed to save photo metadata' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }
    
    return new Response(JSON.stringify({ success: true, photo, outputImage: `data:image/png;base64,${imageData}` }), { 
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
  } catch (error) {
    return new Response(JSON.stringify({ success: false, error: error.message }), { 
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 500
    })
  }
})
