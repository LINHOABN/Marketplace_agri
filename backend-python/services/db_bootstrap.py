import importlib
import logging
from sqlalchemy import text
from database import engine

logger = logging.getLogger("db_bootstrap")

ENUMS = {
    "user_role": "('buyer', 'seller', 'deliverer', 'admin')",
    "order_status": "('pending', 'accepted', 'in_progress', 'delivered', 'cancelled', 'disputed', 'prepared', 'completed', 'shipped')",
    "post_type": "('permanent', 'story')",
    "dispute_status": "('open', 'resolved', 'rejected')",
    "invoice_status": "('generated', 'sent', 'downloaded')",
    "product_unit": "('kg', 'sac', 'piece', 'litre')",
    "transaction_status": "('pending', 'completed', 'failed')",
    "transaction_type": "('deposit', 'withdrawal', 'escrow_lock', 'escrow_release', 'commission', 'refund')",
}

BASE_TABLES = [
    """
    CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        email VARCHAR(255) UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        full_name VARCHAR(255) NOT NULL,
        phone VARCHAR(255),
        is_active BOOLEAN DEFAULT true,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
        location VARCHAR(255),
        description TEXT,
        avatar_url TEXT,
        managed_by_id UUID,
        id_card_url TEXT,
        selfie_url TEXT,
        is_verified BOOLEAN DEFAULT false,
        verification_submitted_at TIMESTAMP,
        lat DOUBLE PRECISION,
        lng DOUBLE PRECISION
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS user_roles (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role user_role NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
        UNIQUE(user_id, role)
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS shops (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name VARCHAR(255) NOT NULL,
        description TEXT,
        logo_url VARCHAR(255),
        banner_url VARCHAR(255),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
        status VARCHAR(50) DEFAULT 'active',
        lat DOUBLE PRECISION,
        lng DOUBLE PRECISION,
        specialties TEXT
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS categories (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name VARCHAR(255) UNIQUE NOT NULL,
        description TEXT,
        icon_url VARCHAR(255),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS products (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
        category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
        name VARCHAR(255) NOT NULL,
        description TEXT,
        price NUMERIC NOT NULL,
        unit product_unit NOT NULL DEFAULT 'piece',
        quantity_available NUMERIC NOT NULL DEFAULT 1,
        image_url VARCHAR(255),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
        location VARCHAR(255),
        media_urls TEXT[] DEFAULT '{}',
        latitude DOUBLE PRECISION,
        longitude DOUBLE PRECISION,
        managed_by_id UUID
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS posts (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type post_type NOT NULL,
        content TEXT NOT NULL,
        media_url VARCHAR(255),
        category VARCHAR(255),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
        expires_at TIMESTAMP WITH TIME ZONE
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS product_reviews (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        reviewer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
        comment TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS notifications (
        id SERIAL PRIMARY KEY,
        user_id UUID REFERENCES users(id) ON DELETE CASCADE,
        type VARCHAR(50) NOT NULL,
        title VARCHAR(255) NOT NULL,
        content TEXT,
        is_read BOOLEAN DEFAULT false,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        target_id VARCHAR(255)
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS admin_tips (
        id SERIAL PRIMARY KEY,
        emoji VARCHAR(50),
        title VARCHAR(255) NOT NULL,
        text TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT NOW(),
        author_id UUID
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS audit_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID,
        action VARCHAR(255) NOT NULL,
        entity_type VARCHAR(255) NOT NULL,
        entity_id UUID,
        details JSONB,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS conversations (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        user1_id UUID,
        user2_id UUID,
        product_id UUID,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        deleted_by_user1 BOOLEAN DEFAULT FALSE,
        deleted_by_user2 BOOLEAN DEFAULT FALSE,
        user1_deleted_at TIMESTAMP,
        user2_deleted_at TIMESTAMP
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS orders (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        buyer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
        status order_status NOT NULL DEFAULT 'pending',
        total_amount NUMERIC NOT NULL,
        delivery_address TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        product_id UUID,
        quantity NUMERIC DEFAULT 1,
        deliverer_id UUID,
        payment_method VARCHAR(100),
        delivery_vendor_id UUID,
        delivery_lat DOUBLE PRECISION,
        delivery_lng DOUBLE PRECISION,
        delivery_fee NUMERIC DEFAULT 0,
        commission_amount NUMERIC DEFAULT 0,
        seller_amount NUMERIC DEFAULT 0
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS disputes (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        initiator_id UUID NOT NULL,
        status dispute_status NOT NULL DEFAULT 'open',
        reason TEXT NOT NULL,
        resolution TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS invoices (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        status invoice_status NOT NULL DEFAULT 'generated',
        pdf_url VARCHAR(255),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS messages (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        sender_id UUID NOT NULL,
        receiver_id UUID,
        content TEXT NOT NULL,
        is_read BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        conversation_id UUID,
        type VARCHAR(50) DEFAULT 'text',
        audio_url TEXT,
        media_url TEXT,
        offer_price NUMERIC,
        offer_status VARCHAR(50) DEFAULT 'pending',
        offer_quantity NUMERIC
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS negotiations (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        product_id UUID,
        buyer_id UUID,
        offered_price NUMERIC,
        status VARCHAR(50) DEFAULT 'pending',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS wallets (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        balance NUMERIC NOT NULL DEFAULT 0.00,
        escrow_balance NUMERIC NOT NULL DEFAULT 0.00,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        is_active BOOLEAN DEFAULT TRUE
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS transactions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        wallet_id UUID NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
        order_id UUID,
        type transaction_type NOT NULL,
        amount NUMERIC NOT NULL,
        status transaction_status NOT NULL DEFAULT 'pending',
        reference VARCHAR(255),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        description TEXT,
        user_id UUID
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS platform_fees (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        transaction_id UUID,
        rate_percent NUMERIC NOT NULL,
        fee_amount NUMERIC NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS platform_settings (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        key VARCHAR(255) UNIQUE NOT NULL,
        value VARCHAR(255) NOT NULL,
        updated_at TIMESTAMP DEFAULT NOW()
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS post_comments (
        id SERIAL PRIMARY KEY,
        post_id VARCHAR(255) NOT NULL,
        user_id UUID,
        content TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS post_likes (
        id SERIAL PRIMARY KEY,
        post_id VARCHAR(255) NOT NULL,
        user_id UUID,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS refresh_tokens (
        token VARCHAR(512) PRIMARY KEY,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at TIMESTAMP WITH TIME ZONE NOT NULL
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS reviews (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        reviewer_id UUID NOT NULL,
        shop_id UUID NOT NULL,
        order_id UUID NOT NULL,
        rating INTEGER NOT NULL,
        comment TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS search_catalog (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        category VARCHAR(255) NOT NULL,
        subcategory VARCHAR(255) NOT NULL,
        common_name VARCHAR(255) NOT NULL,
        scientific_name VARCHAR(255),
        breed_variety VARCHAR(255),
        synonyms TEXT[],
        search_keywords TEXT[],
        local_names TEXT[],
        typos TEXT[],
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS seller_driver_links (
        seller_id UUID NOT NULL,
        deliverer_id UUID NOT NULL,
        created_at TIMESTAMP DEFAULT NOW(),
        PRIMARY KEY (seller_id, deliverer_id)
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS product_likes (
        id SERIAL PRIMARY KEY,
        product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(product_id, user_id)
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS role_requests (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID REFERENCES users(id),
        requested_role VARCHAR(50) NOT NULL,
        status VARCHAR(30) DEFAULT 'pending',
        note TEXT,
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS user_sessions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        refresh_token_hash VARCHAR(128) NOT NULL,
        device_label VARCHAR(255),
        ip_address VARCHAR(64),
        user_agent TEXT,
        is_revoked BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT NOW(),
        expires_at TIMESTAMP NOT NULL,
        last_used_at TIMESTAMP DEFAULT NOW()
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS kyc_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID REFERENCES users(id),
        admin_id UUID REFERENCES users(id),
        action VARCHAR(50),
        note TEXT,
        created_at TIMESTAMP DEFAULT NOW()
    );
    """,
]

NON_DESTRUCTIVE_ALTERS = [
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS id_card_url TEXT;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS selfie_url TEXT;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS is_verified BOOLEAN DEFAULT FALSE;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS verification_submitted_at TIMESTAMP;",
    "ALTER TABLE shops ADD COLUMN IF NOT EXISTS status VARCHAR(50) DEFAULT 'active';",
    "ALTER TABLE orders ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP;",
    "ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_vendor_id UUID;",
    "ALTER TABLE wallets ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;",
    "ALTER TABLE transactions ADD COLUMN IF NOT EXISTS user_id UUID;",
    "ALTER TABLE transactions ADD COLUMN IF NOT EXISTS description TEXT;",
    "ALTER TABLE transactions ADD COLUMN IF NOT EXISTS reference VARCHAR(255);",
    "ALTER TABLE transactions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP;",
    "ALTER TABLE notifications ADD COLUMN IF NOT EXISTS is_read BOOLEAN DEFAULT FALSE;",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS media_urls TEXT[];",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS location VARCHAR(255);",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION;",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS managed_by_id UUID;",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS fcm_token TEXT;",
    "ALTER TABLE shops ADD COLUMN IF NOT EXISTS momo_name VARCHAR(255);",
    "ALTER TABLE shops ADD COLUMN IF NOT EXISTS momo_mtn VARCHAR(50);",
    "ALTER TABLE shops ADD COLUMN IF NOT EXISTS momo_orange VARCHAR(50);",
    "ALTER TABLE disputes ADD COLUMN IF NOT EXISTS initiator_id UUID;",
    """
    CREATE TABLE IF NOT EXISTS site_visits (
        id SERIAL PRIMARY KEY,
        visit_date DATE NOT NULL DEFAULT CURRENT_DATE,
        path VARCHAR(255) DEFAULT '/',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
    );
    """,
    "CREATE INDEX IF NOT EXISTS idx_site_visits_date ON site_visits(visit_date);",
    """
    CREATE TABLE IF NOT EXISTS linho_conversations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID REFERENCES users(id) ON DELETE CASCADE,
        title VARCHAR(255) DEFAULT 'Nouvelle conversation',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT now()
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS linho_messages (
        id SERIAL PRIMARY KEY,
        conversation_id UUID REFERENCES linho_conversations(id) ON DELETE CASCADE,
        role VARCHAR(20) NOT NULL,
        content TEXT NOT NULL,
        intent VARCHAR(60),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
    );
    """,
    "CREATE INDEX IF NOT EXISTS idx_linho_conv_user ON linho_conversations(user_id);",
    "CREATE INDEX IF NOT EXISTS idx_linho_msg_conv ON linho_messages(conversation_id);",
    "ALTER TABLE disputes ADD COLUMN IF NOT EXISTS resolution TEXT;",
    "ALTER TABLE disputes ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP;",
    "CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id ON user_sessions(user_id);",
    "CREATE INDEX IF NOT EXISTS idx_user_sessions_refresh_hash ON user_sessions(refresh_token_hash);",
]


def _exec_statements(statements):
    with engine.connect() as conn:
        for stmt in statements:
            try:
                conn.execute(text(stmt))
                conn.commit()
            except Exception as exc:
                conn.rollback()
                logger.warning("Bootstrap statement skipped: %s", exc)


def ensure_database_ready():
    """Initialize missing PostgreSQL enums, tables, columns, indexes, and seed data idempotently."""
    _exec_statements(['CREATE EXTENSION IF NOT EXISTS "uuid-ossp";', 'CREATE EXTENSION IF NOT EXISTS "pgcrypto";'])

    enum_statements = [
        f"""
        DO $$ BEGIN
            CREATE TYPE {name} AS ENUM {values};
        EXCEPTION
            WHEN duplicate_object THEN null;
        END $$;
        """
        for name, values in ENUMS.items()
    ]
    _exec_statements(enum_statements)
    _exec_statements(BASE_TABLES)
    _exec_statements(NON_DESTRUCTIVE_ALTERS)

    for module_name in (
        "migrations.003_performance_indexes",
        "migrations.004_fashion_categories_and_products",
        "migrations.005_subscriptions_and_manual_payments",
        "migrations.006_orders_delivery_reports",
        "migrations.007_privacy_and_error_logs",
        "migrations.008_manual_momo_unified",
    ):
        try:
            mod = importlib.import_module(module_name)
            if hasattr(mod, "upgrade"):
                mod.upgrade()
        except Exception as exc:
            logger.warning("Migration %s skipped: %s", module_name, exc)

    logger.info("Database bootstrap completed.")
