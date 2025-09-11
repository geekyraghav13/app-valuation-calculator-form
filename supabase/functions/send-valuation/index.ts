// supabase/functions/valuation-email/index.ts

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer";

// --- Simple Mailer wrapper (unchanged) ---
class Mailer {
  private transporter: any;

  constructor(user: string, pass: string) {
    this.transporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 587,
      secure: false,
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
    // Parse body
    const {
      name,
      revenueType,
      appLink,
      revenue,
      marketingCost,
      serverCost,
      profit,
      email,
      phone,
    } = await req.json();
    console.log("Received data for email:", email, "from:", name);

    // --- 1) Calculate valuation with your new rules ---
    const profitNum = Number(profit) || 0;
    let valuationMin = 0;
    let valuationMax = 0;
    let estimatedValuation = 0;
    let formattedValuation = "";

    const rt = typeof revenueType === "string" ? revenueType.toLowerCase() : "";

    if (profitNum <= 0 || profitNum < 1000) {
      // Rule: profit negative or < 1000 → fixed $1000
      valuationMin = 1000;
      valuationMax = 1000;
      estimatedValuation = 1000;
      formattedValuation = "$1,000";
    } else if (rt === "ad" || rt.includes("ad")) {
      // Rule: Ad revenue → 1.0x – 1.7x
      valuationMin = profitNum * 1.0;
      valuationMax = profitNum * 1.7;
      estimatedValuation = (valuationMin + valuationMax) / 2;
      formattedValuation = `${valuationMin.toLocaleString("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 2,
      })} to ${valuationMax.toLocaleString("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 2,
      })}`;
    } else if (
      rt === "subscription" ||
      rt.includes("sub") ||
      rt === "others" ||
      rt.includes("other")
    ) {
      // Rule: Subscription or Others → 1.5x – 2.3x
      valuationMin = profitNum * 1.5;
      valuationMax = profitNum * 2.3;
      estimatedValuation = (valuationMin + valuationMax) / 2;
      formattedValuation = `${valuationMin.toLocaleString("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 2,
      })} to ${valuationMax.toLocaleString("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 2,
      })}`;
    } else {
      // Fallback → 2.5x single multiplier (old logic kept)
      const profitMultiplier = 2.5;
      estimatedValuation = profitNum * profitMultiplier;
      valuationMin = estimatedValuation;
      valuationMax = estimatedValuation;
      formattedValuation = estimatedValuation.toLocaleString("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 2,
      });
    }

    console.log("Valuation computed:", {
      valuationMin,
      valuationMax,
      estimatedValuation,
      formattedValuation,
    });

    // --- 2) Supabase Admin Client (same) ---
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );

    // --- 3) Save to DB (same fields preserved) ---
    const { error: dbError } = await supabaseAdmin
      .from("app_valuations")
      .insert({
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

    // --- 4) Send email ---
    const gmailUser = "dealflow@kalagato.ai";
    const gmailPass = Deno.env.get("GOOGLE_SMTP_APP_PASS") ?? "";
    if (!gmailPass) {
      throw new Error("Missing GOOGLE_SMTP_APP_PASS in environment.");
    }

    const mailer = new Mailer(gmailUser, gmailPass);

    const safeName = name ? String(name) : "";

    let emailValuationHtml = "";
    if (valuationMin === valuationMax) {
      emailValuationHtml = `<h2 style="font-size: 36px; color: #007bff;">${valuationMin.toLocaleString(
        "en-US",
        { style: "currency", currency: "USD", maximumFractionDigits: 2 }
      )}</h2>`;
    } else {
      emailValuationHtml = `<h2 style="font-size: 28px; color: #007bff;">${formattedValuation}</h2>`;
    }

 await mailer.sendMail({
  from: `"Valuation Calculator" <${gmailUser}>`,
  to: email,
  subject: "Your App Valuation Estimate is Here!",
  text: `Your App Valuation Estimate is: ${formattedValuation}`,
  html: `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; background: #ffffff; padding: 20px; border-radius: 8px; border: 1px solid #e5e5e5;">
      
      <p>Hi ${safeName || "there"},</p>

      <p>
        Thank you for using our valuation tool. Based on the details you provided, here is your app's estimated valuation:
      </p>

      <p style="color: #007bff; font-weight: bold; margin: 20px 0;">
        ${emailValuationHtml}
      </p>

      <p>
        This is a valuation range — the final value may vary depending on engagement and other factors.
      </p>

      <p>Set up a meeting with our team:</p>

      <div style="margin: 20px 0;">
        <a href="https://calendly.com/ankit-yadav-kalagato/30min"
           style="background-color: #007bff; padding: 12px 20px; color: #fff; text-decoration: none; border-radius: 5px;">
           Schedule a 30-Min Meeting
        </a>
      </div>

      <p>Best regards,<br>The Team at Kalagato</p>
    </div>
  `,
});

    // --- 5) Return success ---
    return new Response(
      JSON.stringify({
        message: "Successfully sent valuation and saved data.",
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      },
    );
  } catch (error: any) {
    console.error("Caught an error:", error?.message || error);
    return new Response(
      JSON.stringify({ error: String(error?.message || error) }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 500,
      },
    );
  }
});
