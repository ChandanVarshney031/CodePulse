import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

export interface DigestMailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
}

export interface SmtpTransportConfig {
  host: string;
  port: number;
  secure: boolean;
  from: string;
  user?: string;
  password?: string;
}

@Injectable()
export class DigestMailService {
  private readonly logger = new Logger(DigestMailService.name);
  private transporter: nodemailer.Transporter | null = null;

  constructor(@Optional() private readonly configService?: ConfigService) {}

  private getConfig(key: string): string | undefined {
    const fromService = this.configService?.get<string>(key);
    return fromService !== undefined ? fromService : process.env[key];
  }

  /**
   * Resolves SMTP / Mailpit connection configuration from environment/ConfigService.
   */
  resolveSmtpConfig(): SmtpTransportConfig {
    const isProduction = this.getConfig('NODE_ENV') === 'production';
    const host =
      this.getConfig('SMTP_HOST')?.trim() ||
      this.getConfig('MAILPIT_HOST')?.trim() ||
      (isProduction ? '' : 'localhost');
    const from =
      this.getConfig('MAIL_FROM')?.trim() ||
      (isProduction ? '' : 'CodePulse <noreply@codepulse.local>');

    if (!host || !from) {
      throw new Error('SMTP_HOST and MAIL_FROM must be configured.');
    }

    const rawPort = this.getConfig('SMTP_PORT') || '1025';
    const port = Number(rawPort);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error(`Invalid SMTP_PORT value: ${rawPort}`);
    }

    const secure = this.getConfig('SMTP_SECURE') === 'true';
    const user = this.getConfig('SMTP_USER')?.trim() || undefined;
    const password = this.getConfig('SMTP_PASSWORD')?.trim() || undefined;

    return { host, port, secure, from, user, password };
  }

  private getTransporter(config: SmtpTransportConfig): nodemailer.Transporter {
    if (!this.transporter) {
      this.transporter = nodemailer.createTransport({
        host: config.host,
        port: config.port,
        secure: config.secure,
        ...(config.user && config.password
          ? { auth: { user: config.user, pass: config.password } }
          : {}),
      });
    }
    return this.transporter;
  }

  /**
   * Sends a single email via configured SMTP server (or local Mailpit).
   */
  async sendMail(message: DigestMailMessage): Promise<{ messageId?: string }> {
    const config = this.resolveSmtpConfig();
    const transporter = this.getTransporter(config);
    const info = await transporter.sendMail({
      from: config.from,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
      ...(message.headers ? { headers: message.headers } : {}),
    });

    this.logger.debug(
      `Dispatched weekly digest email to ${message.to} via ${config.host}:${config.port}`,
    );
    return { messageId: info?.messageId };
  }
}
