import { serve } from 'https://deno.land/std@0.177.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
// Import the Resend SDK for Deno/Edge environments
import { Resend } from 'https://esm.sh/resend@3.2.0';

// CORS Headers remain the same
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  console.log("Function invoked!");

  // The OPTIONS request handler remains the same
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // Parsing the request body is unchanged
    const { appLink, revenue, marketingCost, serverCost, profit, email, phone } = await req.json();
    console.log("Received data for email:", email);

    // 1. Calculate the valuation (this logic is unchanged)
    const profitMultiplier = 2.5;
    const estimatedValuation = profit * profitMultiplier;
    const formattedValuation = estimatedValuation.toLocaleString('en-US', {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: 0,
    });

    // 2. Initialize Supabase Admin Client (this logic is unchanged)
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );
    console.log("Supabase client initialized.");

    // 3. Save data to the database (this logic is unchanged)
    const { error: dbError } = await supabaseAdmin.from('app_valuations').insert({
      app_link: appLink,
      annual_revenue: revenue,
      marketing_cost: marketingCost,
      server_cost: serverCost,
      annual_profit: profit,
      email: email,
      phone: phone,
      estimated_valuation: estimatedValuation,
    });

    if (dbError) {
      throw new Error(`Database error: ${dbError.message}`);
    }
    console.log("Data successfully saved to database.");

    // 4. --- THIS IS THE NEW PART: Send email with Resend ---

    // Get the Resend API key from Supabase secrets
    const resendApiKey = Deno.env.get('RESEND_API_KEY');
    if (!resendApiKey) {
        throw new Error("RESEND_API_KEY is not set in Supabase secrets.");
    }

    // Initialize the Resend client
    const resend = new Resend(resendApiKey);
    console.log("Resend client initialized.");

    // Send the email
    const { error: emailError } = await resend.emails.send({
        from: 'Valuation Calculator <updates@yournewdomain.com>', // CHANGED: Update this with your new verified email.
        to: email,
        subject: "Your App Valuation Estimate is Here!",
        html: `
            <h1>Your Estimated App Valuation</h1>
            <p>Thank you for using our valuation tool. Based on the details you provided, your app's estimated valuation is:</p>
            <h2 style="font-size: 36px; color: #007bff;">${formattedValuation}</h2>
            <p>This valuation is based on a <strong>${profitMultiplier}x multiplier</strong> of your annual profit.</p>
            <p>If you'd like to discuss this further or explore selling your app, please feel free to schedule a meeting with us:</p>
            <a href="https://calendly.com/ankit-yadav-kalagato/30min" style="display: inline-block; padding: 12px 20px; background-color: #007bff; color: white; text-decoration: none; border-radius: 5px;">Schedule a 30-Min Meeting</a>
            <br><br>
            <p>Best regards,</p>
            <p>The Team at Kalagato</p>
        `,
    });

    if (emailError) {
      // Note: resend.emails.send returns an error object, not throws it
      // UPDATED: Stringify the whole error object for better logging
      throw new Error(`Resend error: ${JSON.stringify(emailError)}`);
    }
    console.log("Email sent successfully via Resend!");

    // 5. Return a success response (this logic is unchanged)
    return new Response(JSON.stringify({ message: "Successfully sent valuation and saved data." }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200,
    });

  } catch (error) {
    // Error handling remains the same
    console.error("Caught an error:", error.message); 
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 500,
    });
  }
})


