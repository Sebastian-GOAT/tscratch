import type { Vec2 } from '@ctypes/Vectors.ts';
import { ctx, penCtx } from '@main/canvas.ts';
import Sprite, { type BoundingBox, type SpriteOptions } from '@main/Sprite.ts';
import TSCMath from '@main/TSCMath.ts';

export interface LineOptions extends SpriteOptions {
    color?: string;
    width?: number;
    from?: Vec2;
    to?: Vec2;
}

export default class Line extends Sprite<LineOptions> {

    public discriminant = 'line';
    public tags = new Set(['line']);

    public color: string;
    public width: number;
    public from: Vec2;
    public to: Vec2;

    public getBoundingBox(): BoundingBox {
        const cos = TSCMath.cos(this.dir);
        const sin = TSCMath.sin(this.dir);

        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;

        for (const vertex of this.getVertices()) {
            const rx = vertex[0] * cos - vertex[1] * sin;
            const ry = vertex[0] * sin + vertex[1] * cos;

            if (rx < minX) minX = rx;
            if (rx > maxX) maxX = rx;
            if (ry < minY) minY = ry;
            if (ry > maxY) maxY = ry;
        }

        const width = maxX - minX;
        const height = maxY - minY;
        const x = minX + width / 2;
        const y = minY + height / 2;

        const off = this.getDrawOffset();

        return {
            x: this.x + x + off[0],
            y: this.y + y + off[1],
            width, height
        };
    }

    public getPath(): Path2D {
        const path = new Path2D;

        const vertices = this.getVertices();

        path.moveTo(vertices[0][0], vertices[0][1]);
        path.lineTo(vertices[1][0], vertices[1][1]);
        path.lineTo(vertices[2][0], vertices[2][1]);
        path.lineTo(vertices[3][0], vertices[3][1]);
        path.closePath();

        return path;
    }

    private getVertices(): [Vec2, Vec2, Vec2, Vec2] {
        const fromX = this.from[0] * this.size;
        const fromY = -this.from[1] * this.size;
        const toX = this.to[0] * this.size;
        const toY = -this.to[1] * this.size;

        const dx = toX - fromX;
        const dy = toY - fromY;
        const length = Math.hypot(dx, dy);
        const halfWidth = this.width * this.size / 2;

        const normalX = length ? -dy / length * halfWidth : halfWidth;
        const normalY = length ? dx / length * halfWidth : 0;

        return [
            [fromX + normalX, fromY + normalY],
            [toX + normalX, toY + normalY],
            [toX - normalX, toY - normalY],
            [fromX - normalX, fromY - normalY]
        ];
    }

    public draw(stamping?: true): void {
        const c = stamping ? penCtx : ctx;

        c.save();

        this.applyDrawTransform(c);

        const path = this.getCachedPath();

        c.fillStyle = this.color;
        c.fill(path);

        c.restore();
    }

    public create(options?: LineOptions): this {
        return new Line(options) as this;
    }

    protected getCreateOptions(): LineOptions {
        return {
            ...this.baseCreateOptions,
            color: this.color,
            from: this.from,
            to: this.to,
            width: this.width
        };
    }

    public setColor(color: string) {
        this.color = color;
        this.refresh();
    }

    public setFrom(from: Vec2) {
        this.from = from;
        this.invalidatePath();
        this.refresh();
    }

    public setTo(to: Vec2) {
        this.to = to;
        this.invalidatePath();
        this.refresh();
    }

    public setWidth(width: number) {
        this.width = width;
        this.invalidatePath();
        this.refresh();
    }

    constructor(options?: LineOptions) {
        super(options);

        this.color = options?.color ?? 'black';
        this.width = options?.width ?? 2;
        this.from = options?.from ?? [0, -50];
        this.to = options?.to ?? [0, 50];
        if (options?.tags)
            this.tags = new Set([...this.tags, ...options.tags]);

        this.initDraw();
    }
}