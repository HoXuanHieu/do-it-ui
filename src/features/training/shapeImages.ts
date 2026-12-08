import appleBody from '../../assets/body-shapes/apple_body.png'
import appleIcon from '../../assets/body-shapes/apple_icon.png'
import hourglassBody from '../../assets/body-shapes/hourglass_body.png'
import hourglassIcon from '../../assets/body-shapes/hourglass_icon.png'
import invertedBody from '../../assets/body-shapes/inverted_triangle_body.png'
import invertedIcon from '../../assets/body-shapes/inverted_triangle_icon.png'
import pearBody from '../../assets/body-shapes/pear_body.png'
import pearIcon from '../../assets/body-shapes/pear_icon.png'
import rectangleBody from '../../assets/body-shapes/rectangle_body.png'
import rectangleIcon from '../../assets/body-shapes/rectangle_icon.png'
import mTrapezoidBody from '../../assets/body-shapes/square_male_body.png'
import mTrapezoidIcon from '../../assets/body-shapes/square_male_icon.png'
import mTriangleBody from '../../assets/body-shapes/triangle_male_body.png'
import mTriangleIcon from '../../assets/body-shapes/triangle_male_icon.png'
import mInvertedTriangleBody from '../../assets/body-shapes/inverted_triangle_male_body.png'
import mInvertedTriangleIcon from '../../assets/body-shapes/inverted_triangle_male_icon.png'
import mRectangleBody from '../../assets/body-shapes/rectangle_male_body.png'
import mRectangleIcon from '../../assets/body-shapes/rectangle_male_icon.png'
import mOvalBody from '../../assets/body-shapes/oval_male_body.png'
import mOvalIcon from '../../assets/body-shapes/oval_male_icon.png'
import type { BodyShape } from './api'

/** Illustrated body shapes (figure + shape icon); shapes without one fall back to `maleShapeArt` in library.ts. */
export const FEMALE_SHAPE_IMG: Partial<Record<BodyShape, { body: string; icon: string }>> = {
  Pear: { body: pearBody, icon: pearIcon },
  Apple: { body: appleBody, icon: appleIcon },
  Hourglass: { body: hourglassBody, icon: hourglassIcon },
  InvertedTriangle: { body: invertedBody, icon: invertedIcon },
  Rectangle: { body: rectangleBody, icon: rectangleIcon },
}

/** Square model art is used for Trapezoid. */
export const MALE_SHAPE_IMG: Partial<Record<BodyShape, { body: string; icon: string }>> = {
  Trapezoid: { body: mTrapezoidBody, icon: mTrapezoidIcon },
  Triangle: { body: mTriangleBody, icon: mTriangleIcon },
  InvertedTriangle: { body: mInvertedTriangleBody, icon: mInvertedTriangleIcon },
  Rectangle: { body: mRectangleBody, icon: mRectangleIcon },
  Oval: { body: mOvalBody, icon: mOvalIcon },
}
