// supabase/functions/valuation-email/index.ts

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer";

// --- Simple Mailer wrapper (unchanged behavior, just Deno-friendly import) ---
class Mailer {
  private transporter: any;

  constructor(user: string, pass: string) {
    this.transporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 587,
      secure: false, // true for 465, false for 587
      auth: { user, pass },
    });
  }

  async sendMail({
    from,
    to,
    subject,
    text,
    html,
  }: {
    from: string;
    to: string | string[];
    subject: string;
    text?: string;
    html?: string;
  }) {
    try {
      const info = await this.transporter.sendMail({
        from,
        to,
        subject,
        text,
        html,
      });
      console.log("✅ Message sent:", info.messageId);
      return info;
    } catch (error: any) {
      console.error("❌ Error sending mail:", error?.message || error);
      throw error;
    }
  }
}

// --- CORS headers (same) ---
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  console.log("Function invoked!");

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    // Parse body (same)
    const {
      appLink,
      revenue,
      marketingCost,
      serverCost,
      profit,
      email,
      phone,
    } = await req.json();
    console.log("Received data for email:", email);

    // 1) Calculate valuation (same)
    const profitMultiplier = 2.5;
    const estimatedValuation = profit * profitMultiplier;
    const formattedValuation = estimatedValuation.toLocaleString("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    });

    // 2) Supabase Admin Client (same)
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );
    console.log("Supabase client initialized.");

    // 3) Save to DB (same)
    const { error: dbError } = await supabaseAdmin.from("app_valuations").insert({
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

    // 4) Send email via nodemailer (Resend removed)
    const gmailUser = "dealflow@kalagato.ai";
    const gmailPass = Deno.env.get("GOOGLE_SMTP_APP_PASS") ?? "";
    if (!gmailPass) {
      throw new Error("Missing GOOGLE_SMTP_APP_PASS in environment.");
    }

    const mailer = new Mailer(gmailUser, gmailPass);
    await mailer.sendMail({
      from: `"Valuation Calculator" <${gmailUser}>`,
      to: email,
      subject: "Your App Valuation Estimate is Here!",
      text: "Your App Valuation Estimate is Here!",
      html: `
        <h1>Your Estimated App Valuation</h1>
        <p>Thank you for using our valuation tool. Based on the details you provided, your app's estimated valuation is:</p>
        <h2 style="font-size: 36px; color: #007bff;">${formattedValuation}</h2>
        <p>This valuation is based on a <strong>${profitMultiplier}x multiplier</strong> of your annual profit.</p>
        <p>If you'd like to discuss this further or explore selling your app, please feel free to schedule a meeting with us:</p>
        <a href="https://calendly.com/ankit-yadav-kalagato/30min"
           style="display: inline-block; padding: 12px 20px; background-color: #007bff; color: white; text-decoration: none; border-radius: 5px;">
           Schedule a 30-Min Meeting
        </a>
        <br><br>
        <p>Best regards,</p>
        <p>The Team at Kalagato</p>
      `,
    });

    // 5) Return success (same)
    return new Response(
      JSON.stringify({ message: "Successfully sent valuation and saved data." }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 },
    );
  } catch (error: any) {
    console.error("Caught an error:", error?.message || error);
    return new Response(JSON.stringify({ error: String(error?.message || error) }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});
