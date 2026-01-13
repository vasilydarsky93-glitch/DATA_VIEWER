"""Initial schema

Revision ID: 0001
Revises: 
Create Date: 2026-01-12 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = '0001'
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Create datasets table
    op.create_table(
        'datasets',
        sa.Column('id', sa.String(), nullable=False),
        sa.Column('name', sa.String(), nullable=False),
        sa.Column('task_type', sa.Enum('classification', 'semantic', 'generative', 'rag', 'agent', name='datasettasktype'), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_datasets_name'), 'datasets', ['name'], unique=False)
    op.create_index(op.f('ix_datasets_created_at'), 'datasets', ['created_at'], unique=False)

    # Create import_jobs table
    op.create_table(
        'import_jobs',
        sa.Column('id', sa.String(), nullable=False),
        sa.Column('dataset_id', sa.String(), nullable=False),
        sa.Column('status', sa.Enum('running', 'succeeded', 'failed', name='importstatus'), nullable=False),
        sa.Column('original_filename', sa.String(), nullable=False),
        sa.Column('s3_key', sa.String(), nullable=True),
        sa.Column('error', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['dataset_id'], ['datasets.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_import_jobs_dataset_id'), 'import_jobs', ['dataset_id'], unique=False)
    op.create_index(op.f('ix_import_jobs_status'), 'import_jobs', ['status'], unique=False)

    # Create samples table
    op.create_table(
        'samples',
        sa.Column('id', sa.String(), nullable=False),
        sa.Column('dataset_id', sa.String(), nullable=False),
        sa.Column('input', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column('output', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column('ground_truth', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column('metadata', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['dataset_id'], ['datasets.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_samples_dataset_id'), 'samples', ['dataset_id'], unique=False)
    op.create_index(op.f('ix_samples_created_at'), 'samples', ['created_at'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_samples_created_at'), table_name='samples')
    op.drop_index(op.f('ix_samples_dataset_id'), table_name='samples')
    op.drop_table('samples')
    
    op.drop_index(op.f('ix_import_jobs_status'), table_name='import_jobs')
    op.drop_index(op.f('ix_import_jobs_dataset_id'), table_name='import_jobs')
    op.drop_table('import_jobs')
    
    op.drop_index(op.f('ix_datasets_created_at'), table_name='datasets')
    op.drop_index(op.f('ix_datasets_name'), table_name='datasets')
    op.drop_table('datasets')
    
    # Drop enums
    op.execute('DROP TYPE IF EXISTS datasettasktype')
    op.execute('DROP TYPE IF EXISTS importstatus')
